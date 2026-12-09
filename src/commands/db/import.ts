import {resolve} from 'node:path'

import {Args, Flags} from '@oclif/core'

import {BaseCommand} from '../../base.js'
import {batches, fieldTypesOf, formatOfPath, readRecords, type FieldTypes, type RecordFormat} from '../../lib/records-io.js'

export default class DbImport extends BaseCommand {
  static description = `Import records into a collection from a CSV, JSON or JSON-lines file

Reads the file on your computer and sends the records in batches with the
normal insert-many call. You need create rights on the collection
(database:create); the collection's schema checks every record. CSV cells are
read by the schema's field types (numbers, yes/no, objects and lists as JSON);
_meta.* columns are left out, _id is kept, so a file made by "db export"
imports back. --check reads and checks the file and sends nothing.`

  static examples = [
    '<%= config.bin %> db import orders orders.csv',
    '<%= config.bin %> db import orders orders.json --batch 200',
    '<%= config.bin %> db import orders orders.csv --check',
  ]

  static args = {
    collection: Args.string({required: true, description: 'Collection name'}),
    file: Args.string({required: true, description: 'CSV, JSON (one array) or JSON-lines file'}),
  }

  static flags = {
    format: Flags.string({description: 'csv, json or jsonl (default: from the file extension)', options: ['csv', 'json', 'jsonl']}),
    batch: Flags.integer({description: 'Records per insert-many call', default: 200}),
    check: Flags.boolean({description: 'Read and check the file, show what would be sent, send nothing', default: false}),
  }

  async run(): Promise<unknown> {
    const {args, flags} = await this.parse(DbImport)
    const client = this.client(flags)
    const path = resolve(args.file)
    const format = (flags.format as RecordFormat | undefined) ?? formatOfPath(path)

    // CSV holds text only: the schema says which cells are numbers, yes/no or JSON.
    const types = format === 'csv' ? await this.fieldTypes(client, args.collection) : {}
    const {records, problems} = await readRecords(path, format, types)

    if (problems.length > 0) {
      const lines = problems.slice(0, 20).map((p) => `  line ${p.line}: ${p.message}`).join('\n')
      this.error(`${problems.length} row(s) of ${path} cannot be read; nothing was sent:\n${lines}`)
    }

    const parts = batches(records, Math.max(1, flags.batch))
    if (flags.check) {
      const report = {file: path, format, records: records.length, batches: parts.length, first: records[0] ?? null}
      this.print(`${records.length} records ready in ${parts.length} batch(es); nothing sent.\nFirst record: ${JSON.stringify(report.first)}`)
      return report
    }

    let inserted = 0
    for (const [index, part] of parts.entries()) {
      try {
        await client.api.database.insertMany({collectionName: args.collection, documents: JSON.stringify(part)})
      } catch (error) {
        this.error(
          `Batch ${index + 1} of ${parts.length} was refused after ${inserted} records went in ` +
            `(records ${inserted + 1}–${inserted + part.length}): ${(error as Error).message}`,
        )
      }
      inserted += part.length
      if (!this.jsonEnabled()) process.stderr.write(`\r${inserted} / ${records.length} records…`)
    }
    if (!this.jsonEnabled()) process.stderr.write('\n')

    const result = {collection: args.collection, file: path, inserted, batches: parts.length}
    this.print(`${inserted} records imported into ${args.collection}`)
    return result
  }

  /** The published schema's field types; none (and a note) when the schema cannot be read. */
  private async fieldTypes(client: ReturnType<BaseCommand['client']>, collection: string): Promise<FieldTypes> {
    try {
      let after: string | undefined
      for (let page = 0; page < 50; page++) {
        const res = await client.hub.database.getDatabaseSchemas({pageSize: 100, startingAfter: after})
        const match = res.list?.items?.find((s) => s.schemaName === collection)
        if (match) {
          const schema = await client.hub.database.getDatabaseSchema({id: match.viewId})
          return fieldTypesOf(schema.item?.dataSchema?.json)
        }
        if (!res.list?.hasMore || !res.list.startingAfter) break
        after = res.list.startingAfter
      }
    } catch {
      // fall through
    }
    process.stderr.write(`Note: the schema of ${collection} could not be read; CSV cells are sent as text (JSON cells as JSON).\n`)
    return {}
  }
}
