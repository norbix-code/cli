import type {Norbix} from '@norbix.ai/ts'

/**
 * Database list export (gateway feat/records-export): a collection's records
 * written into the project's Files as one CSV or JSON file, in the background.
 *
 * TODO(sdk): the four routes are newer than the published @norbix.ai/ts
 * (4.89.x). Each call below uses the typed SDK method when the installed SDK
 * has it (`hub.database.createCollectionExport`, …) and otherwise sends the
 * same route through the module transport (same auth, env rule and retry).
 * After the SDK release that has them, bump @norbix.ai/ts and call the typed
 * methods (or `hub.database.exportRecords`) directly; drop the fallback.
 */

export const EXPORTS_PATH = '/{version}/database/collections/{collectionName}/exports'
export const EXPORT_PATH = `${EXPORTS_PATH}/{id}`

/** Export states after which the CLI stops reading the run. */
export const EXPORT_SETTLED_STATUSES = ['Completed', 'Failed']

export const EXPORT_FORMATS = ['csv', 'json'] as const
export type ExportFormat = (typeof EXPORT_FORMATS)[number]

/** One export run, as `GET …/exports/{id}` answers it (CollectionExportDto). */
export interface CollectionExport {
  id: string
  schema?: {schemaId?: string; schemaName?: string; databaseIntegrationId?: string}
  format: string
  scope?: string
  filter?: string
  contactId?: string
  schemaVersion?: number
  status: string
  totalExported: number
  file?: {path?: string; integrationId?: string; resource?: {sizeBytes?: number; originalFileName?: string}}
  /** Only on a single read of a Completed run; valid 15 minutes, no auth header. */
  downloadUrl?: string
  failureReason?: string
  createdOn?: string
  startedOn?: string
  completedOn?: string
}

export interface CreateExportRequest {
  collectionName: string
  format?: string
  filter?: string
  contactId?: string
  databaseIntegrationId?: string
}

export interface ExportRef {
  collectionName: string
  id: string
  databaseIntegrationId?: string
}

export interface ListExportsRequest {
  collectionName: string
  databaseIntegrationId?: string
  pageSize?: number
  startingAfter?: string
  endingBefore?: string
}

type Transport = {send: (call: Record<string, unknown>) => Promise<unknown>}
type Method = (request: unknown) => Promise<unknown>

/** The four export routes: the typed SDK method when installed, else the module transport. */
export function exportsApi(client: Norbix) {
  const db = client.hub.database as unknown as Record<string, unknown> & {transport: Transport}
  const call = (method: string, verb: string, path: string, pathParams: string[], request: object): Promise<unknown> => {
    const typed = db[method]
    if (typeof typed === 'function') return (typed as Method)(request)
    return db.transport.send({target: 'hub', path, method: verb, request, pathParams, scope: 'project'})
  }

  return {
    create: (r: CreateExportRequest) => call('createCollectionExport', 'POST', EXPORTS_PATH, ['collectionName'], r) as Promise<{id?: string}>,
    list: (r: ListExportsRequest) =>
      call('getCollectionExports', 'GET', EXPORTS_PATH, ['collectionName'], r) as Promise<{
        result?: {items?: CollectionExport[]; hasMore?: boolean; startingAfter?: string; endingBefore?: string}
      }>,
    get: (r: ExportRef) => call('getCollectionExport', 'GET', EXPORT_PATH, ['collectionName', 'id'], r) as Promise<{result?: CollectionExport}>,
    delete: (r: ExportRef) => call('deleteCollectionExport', 'DELETE', EXPORT_PATH, ['collectionName', 'id'], r),
  }
}

/** `./orders-exp_123.csv` — the default file name of a download. */
export function defaultExportFile(collection: string, id: string, format: string): string {
  const safe = collection.replaceAll(/[^\w.-]/g, '_')
  return `./${safe}-${id}.${format === 'json' ? 'json' : 'csv'}`
}

/** One line per run for `db exports`: id, status, count, format, when. */
export function renderExports(runs: CollectionExport[]): string {
  if (runs.length === 0) return 'No exports yet.'
  return runs
    .map((r) =>
      [r.id, r.status, `${r.totalExported ?? 0} records`, r.format, r.scope === 'own' ? 'own records' : undefined, r.createdOn, r.failureReason]
        .filter(Boolean)
        .join('  '),
    )
    .join('\n')
}

/** The lines `db exports get` prints for one run. */
export function renderExport(run: CollectionExport): string {
  const lines = [
    `Export ${run.id}: ${run.status}, ${run.totalExported ?? 0} records, ${run.format}${run.scope === 'own' ? ' (only your own records)' : ''}`,
  ]
  if (run.filter) lines.push(`Filter: ${run.filter}`)
  if (run.contactId) lines.push(`Contact: ${run.contactId}`)
  if (run.file?.path) lines.push(`File: ${run.file.path}`)
  if (run.downloadUrl) lines.push(`Download (15 minutes): ${run.downloadUrl}`)
  if (run.failureReason) lines.push(`Failed: ${run.failureReason}`)
  return lines.join('\n')
}
