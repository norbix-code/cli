import {Args, Flags} from '@oclif/core'
import {writeFile} from 'node:fs/promises'

import {BaseCommand} from '../../base.js'
import {CliError} from '../../lib/cli-error.js'
import {EXIT} from '../../lib/exit-codes.js'
import {
  type CollectionExport,
  defaultExportFile,
  EXPORT_FORMATS,
  EXPORT_SETTLED_STATUSES,
  exportsApi,
} from '../../lib/exports.js'
import {readJsonInput} from '../../lib/json.js'

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

export default class DbExport extends BaseCommand {
  static description = `Export a collection's records to a CSV or JSON file

Starts an export in the background (the file is written into the project's
Files at exports/<schemaId>/<exportId>_<collection>.<ext>), waits for it with
progress on stderr, then downloads the file to --out (default
./<collection>-<exportId>.<ext>). --no-wait prints the export id and stops;
read it later with \`db exports get <collection> <id>\`.

CSV: UTF-8 with BOM, a header row (_id, the schema's fields, _meta.createdOn,
_meta.modifiedOn, _meta.responsibleUserId); objects and lists as JSON in the
cell. JSON: one array of records. Needs database:read on the collection (with
only database:readOwn you get your own records) and the Files module on, with
a default Files integration.`

  static examples = [
    '<%= config.bin %> db export orders',
    `<%= config.bin %> db export orders --format json --filter '{"status":"paid"}' --out paid.json`,
    '<%= config.bin %> db export orders --no-wait --json',
    '<%= config.bin %> db export orders --format json --dry-run',
  ]

  static args = {
    collection: Args.string({required: true, description: 'Collection name'}),
  }

  static flags = {
    ...BaseCommand.dryRunFlags,
    format: Flags.string({options: [...EXPORT_FORMATS], default: 'csv', description: 'File format'}),
    filter: Flags.string({char: 'f', description: 'Only records matching this JSON filter (inline, @file or `-` for stdin); every record when left out'}),
    'contact-id': Flags.string({description: "Only this contact's records (ct_…)"}),
    'database-integration': Flags.string({description: 'Database integration ID (int_…); the default one of the environment when left out'}),
    out: Flags.string({char: 'o', description: 'Where to save the file (default ./<collection>-<exportId>.<ext>)'}),
    wait: Flags.boolean({default: true, allowNo: true, description: 'Wait for the export and download the file (--no-wait: print the id and stop)'}),
    timeout: Flags.integer({min: 1, default: 600, description: 'Seconds to wait for the export to finish'}),
  }

  async run(): Promise<unknown> {
    const {args, flags} = await this.parse(DbExport)
    const client = this.client(flags)
    const exports = exportsApi(client)
    const collectionName = args.collection

    const created = await exports.create({
      collectionName,
      format: flags.format,
      filter: flags.filter ? await readJsonInput(flags.filter, 'filter') : undefined,
      contactId: flags['contact-id'],
      databaseIntegrationId: flags['database-integration'],
    })
    const id = created?.id
    if (!id) throw new CliError({exit: EXIT.INTERNAL, code: 'NO_EXPORT_ID', message: 'The Hub did not answer an export id.'})

    if (!flags.wait) {
      this.print(`Export ${id} started. Read it with: norbix db exports get ${collectionName} ${id}`)
      return {id, collectionName, status: 'Created'}
    }

    const run = await this.waitFor(exports, collectionName, id, flags.timeout, flags['database-integration'])
    if (run.status === 'Failed') {
      throw new CliError({
        exit: EXIT.SERVER,
        code: 'EXPORT_FAILED',
        message: `Export ${id} failed: ${run.failureReason ?? 'no reason given'}`,
        context: {export: run},
      })
    }

    if (!run.downloadUrl) {
      throw new CliError({exit: EXIT.INTERNAL, code: 'NO_DOWNLOAD_URL', message: `Export ${id} is Completed but the Hub gave no download link.`})
    }

    // A plain GET: the link is signed (or a Norbix files link); never send the bearer token with it.
    const res = await fetch(run.downloadUrl)
    if (!res.ok) {
      throw new CliError({exit: EXIT.NETWORK, code: 'DOWNLOAD_FAILED', message: `Download failed: HTTP ${res.status} ${res.statusText}`})
    }

    const target = flags.out ?? defaultExportFile(collectionName, id, run.format || flags.format)
    const bytes = Buffer.from(await res.arrayBuffer())
    await writeFile(target, bytes)

    this.print(`Exported ${run.totalExported} records of ${collectionName} → ${target} (${bytes.length} bytes).`)
    const {downloadUrl: _link, ...rest} = run
    return {...rest, savedTo: target, sizeBytes: bytes.length}
  }

  /** Reads the run every 1.5 s until Completed or Failed; progress goes to stderr (stdout stays clean for --json). */
  private async waitFor(
    exports: ReturnType<typeof exportsApi>,
    collectionName: string,
    id: string,
    timeoutSeconds: number,
    databaseIntegrationId?: string,
  ): Promise<CollectionExport> {
    const deadline = Date.now() + timeoutSeconds * 1000
    let last = -1
    for (;;) {
      const run = (await exports.get({collectionName, id, databaseIntegrationId}))?.result
      if (!run) throw new CliError({exit: EXIT.INTERNAL, code: 'NO_EXPORT', message: `The Hub answered no export for ${id}.`})
      if (!this.jsonEnabled() && run.totalExported !== last) {
        process.stderr.write(`${run.status}: ${run.totalExported ?? 0} records written\n`)
        last = run.totalExported
      }

      if (EXPORT_SETTLED_STATUSES.includes(run.status)) return run
      if (Date.now() >= deadline) {
        throw new CliError({
          exit: EXIT.NETWORK,
          code: 'EXPORT_TIMEOUT',
          message: `Export ${id} is still ${run.status} after ${timeoutSeconds} s.`,
          hint: `It keeps running. Read it later with: norbix db exports get ${collectionName} ${id}`,
        })
      }

      await sleep(Math.min(1500, Math.max(0, deadline - Date.now())))
    }
  }
}
