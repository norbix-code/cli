import {rmSync} from 'node:fs'
import {resolve} from 'node:path'

import {Args, Flags} from '@oclif/core'

import {BaseCommand} from '../../base.js'
import {readJsonInput} from '../../lib/json.js'
import {exportRecords, formatOfPath, pageOf, type RecordFormat} from '../../lib/records-io.js'

export default class DbExport extends BaseCommand {
  static description = `Export the records of a collection to a CSV, JSON or JSON-lines file

Pages through the collection with the normal find call and writes one file on
your computer. You need read rights on the collection (database:read). With
only "own records" rights, add --own: you get the records you are
responsible for. Records are written as stored: every language of a
translated field, reference fields as ids. CSV: a header row with every field
the records hold, objects and lists as JSON in the cell. A file made here
imports back with "db import".`

  static examples = [
    '<%= config.bin %> db export orders',
    `<%= config.bin %> db export orders --filter '{"status":"paid"}' --out paid-orders.csv`,
    '<%= config.bin %> db export orders --format jsonl --out orders.jsonl',
    '<%= config.bin %> db export orders --own --out my-orders.json',
  ]

  static args = {
    collection: Args.string({required: true, description: 'Collection name'}),
  }

  static flags = {
    out: Flags.string({char: 'o', description: 'File to write (default: ./<collection>.<format>). The format follows its extension unless --format is set'}),
    format: Flags.string({description: 'csv, json or jsonl (default: from --out, else csv)', options: ['csv', 'json', 'jsonl']}),
    filter: Flags.string({char: 'f', description: 'Only the records matching this JSON filter (inline, @file or `-` for stdin)'}),
    own: Flags.boolean({description: 'Only the records you are responsible for (for a caller with "own records" rights)', default: false}),
    'page-size': Flags.integer({description: 'Records asked for per call', default: 100}),
  }

  async run(): Promise<unknown> {
    const {args, flags} = await this.parse(DbExport)
    const client = this.client(flags)

    const format: RecordFormat = (flags.format as RecordFormat | undefined) ?? (flags.out ? formatOfPath(flags.out) : 'csv')
    const path = resolve(flags.out ?? `${args.collection}.${format}`)
    const filter = flags.filter ? await readJsonInput(flags.filter, 'filter') : undefined

    const fetchPage = async (startingAfter: string | undefined) => {
      const request = {
        collectionName: args.collection,
        filter,
        pageSize: flags['page-size'],
        startingAfter,
        allLanguages: true,
      }
      return pageOf(flags.own ? await client.api.database.findOwn(request) : await client.api.database.find(request))
    }

    try {
      const result = await exportRecords(fetchPage, path, format, (n) => {
        if (!this.jsonEnabled()) process.stderr.write(`\r${n} records…`)
      })
      if (!this.jsonEnabled()) process.stderr.write('\n')
      this.print(`${result.records} records written to ${result.path}`)
      return result
    } catch (error) {
      // A refused first page (no read right, unknown collection) leaves no half file.
      rmSync(path, {force: true})
      throw error
    }
  }
}
