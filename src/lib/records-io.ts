/**
 * Export and import of a Database list, done by the client (no server
 * export): export pages through the list with the normal find call, import
 * sends the file in batches with the normal insert-many call. Every call
 * runs with the caller's own rights, checked by the server — export needs
 * `database:read` (or `readOwn` with --own), import needs `database:create`.
 *
 * The same module is copied into the local MCP package (`@norbix.ai/mcp`);
 * keep the two in step.
 */
import {createReadStream, createWriteStream, mkdtempSync, rmSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {extname, join} from 'node:path'
import {createInterface} from 'node:readline'

export type RecordFormat = 'json' | 'jsonl' | 'csv'

export type JsonRecord = Record<string, unknown>

/** One page of records as the find call answers it. */
export interface RecordPage {
  items: JsonRecord[]
  hasMore: boolean
  /** The cursor for the next page. */
  startingAfter?: string
}

export type FetchPage = (startingAfter: string | undefined) => Promise<RecordPage>

/** The record's system fields written as CSV columns, after the record's own fields. */
export const META_COLUMNS = ['_meta.createdOn', '_meta.modifiedOn', '_meta.responsibleUserId'] as const

/** The format a file name says (`.csv`, `.jsonl` / `.ndjson`, anything else JSON). */
export function formatOfPath(path: string): RecordFormat {
  const ext = extname(path).toLowerCase()
  if (ext === '.csv') return 'csv'
  if (ext === '.jsonl' || ext === '.ndjson') return 'jsonl'
  return 'json'
}

/** The find answer (`{list: {items, hasMore, startingAfter}}`) as a page. */
export function pageOf(answer: unknown): RecordPage {
  const list = (answer as {list?: {items?: unknown[]; hasMore?: boolean; startingAfter?: string}} | undefined)?.list
  return {
    items: (list?.items ?? []).filter((x): x is JsonRecord => typeof x === 'object' && x !== null && !Array.isArray(x)),
    hasMore: list?.hasMore === true,
    startingAfter: list?.startingAfter ?? undefined,
  }
}

/**
 * Every page, in order. Stops when the server says there is no more, when a
 * page is empty, or when a page says "more" but gives no cursor (which would
 * loop forever).
 */
export async function* pages(fetchPage: FetchPage): AsyncGenerator<RecordPage> {
  let cursor: string | undefined
  for (;;) {
    const page = await fetchPage(cursor)
    yield page
    if (!page.hasMore || page.items.length === 0 || !page.startingAfter) return
    cursor = page.startingAfter
  }
}

/**
 * The pages, with the first one already read: a refused first page (no read
 * right, unknown collection) throws here, before any file is created.
 */
async function firstThenRest(fetchPage: FetchPage): Promise<AsyncGenerator<RecordPage>> {
  const it = pages(fetchPage)
  const first = await it.next()
  return (async function* () {
    if (first.done) return
    yield first.value
    yield* it
  })()
}

export interface ExportResult {
  path: string
  format: RecordFormat
  records: number
  columns?: string[]
}

/**
 * Pages through the list and writes one file. JSON is one array, JSONL one
 * record per line, CSV a header row and one row per record. The CSV columns
 * are every field the records hold, in the order they first appear (`_id`
 * first, then `_meta.*`), so the records are kept on disk as JSON lines first
 * and the CSV is written in a second pass — nothing but one page is held in
 * memory.
 */
export async function exportRecords(
  fetchPage: FetchPage,
  path: string,
  format: RecordFormat,
  onProgress?: (records: number) => void,
): Promise<ExportResult> {
  const all = await firstThenRest(fetchPage)
  if (format !== 'csv') {
    const out = createWriteStream(path, {encoding: 'utf8'})
    try {
      let records = 0
      if (format === 'json') out.write('[')
      for await (const page of all) {
        for (const record of page.items) {
          if (format === 'json') out.write((records === 0 ? '\n' : ',\n') + JSON.stringify(record))
          else out.write(JSON.stringify(record) + '\n')
          records++
        }
        onProgress?.(records)
      }
      if (format === 'json') out.write(records === 0 ? ']\n' : '\n]\n')
      await closeStream(out)
      return {path, format, records}
    } catch (error) {
      // A refused page (no read right, unknown collection) leaves no half file.
      await abortStream(out)
      rmSync(path, {force: true})
      throw error
    }
  }

  const scratch = mkdtempSync(join(tmpdir(), 'norbix-export-'))
  const lines = join(scratch, 'records.jsonl')
  try {
    const keys = new Set<string>()
    let hasMeta = false
    let records = 0
    const tmp = createWriteStream(lines, {encoding: 'utf8'})
    try {
      for await (const page of all) {
        for (const record of page.items) {
          for (const key of Object.keys(record)) {
            if (key === '_meta') hasMeta = true
            else if (key !== '_id') keys.add(key)
          }
          tmp.write(JSON.stringify(record) + '\n')
          records++
        }
        onProgress?.(records)
      }
      await closeStream(tmp)
    } catch (error) {
      // Close the scratch file before its folder is removed (finally below).
      await abortStream(tmp)
      throw error
    }

    const columns = ['_id', ...keys, ...(hasMeta ? META_COLUMNS : [])]
    // A byte-order mark so spreadsheet apps read every language right.
    const out = createWriteStream(path, {encoding: 'utf8'})
    try {
      out.write('\uFEFF' + columns.map(csvQuote).join(',') + '\r\n')
      const reader = createInterface({input: createReadStream(lines, {encoding: 'utf8'}), crlfDelay: Infinity})
      for await (const line of reader) {
        if (!line) continue
        const record = JSON.parse(line) as JsonRecord
        out.write(columns.map((c) => csvCell(valueAt(record, c))).join(',') + '\r\n')
      }
      await closeStream(out)
    } catch (error) {
      await abortStream(out)
      rmSync(path, {force: true})
      throw error
    }
    return {path, format, records, columns}
  } finally {
    rmSync(scratch, {recursive: true, force: true})
  }
}

/** The value at `a.b` (only `_meta.*` is ever dotted), or undefined. */
export function valueAt(record: JsonRecord, column: string): unknown {
  if (!column.startsWith('_meta.')) return record[column]
  const meta = record._meta
  return meta && typeof meta === 'object' ? (meta as JsonRecord)[column.slice('_meta.'.length)] : undefined
}

/** One CSV cell: text as is, an object or a list as compact JSON, nothing for null. */
export function csvCell(value: unknown): string {
  if (value === undefined || value === null) return ''
  if (typeof value === 'object') return csvQuote(JSON.stringify(value))
  return csvQuote(String(value))
}

/** RFC 4180 quoting. */
export function csvQuote(text: string): string {
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** Parses RFC 4180 CSV (quoted cells may hold commas, quotes and line breaks). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const src = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''))
}

/** The JSON Schema type of each top-level field, from a published data schema. */
export type FieldTypes = Record<string, string>

export function fieldTypesOf(dataSchemaJson: string | undefined): FieldTypes {
  if (!dataSchemaJson) return {}
  try {
    const schema = JSON.parse(dataSchemaJson) as {properties?: Record<string, {type?: string | string[]}>}
    const out: FieldTypes = {}
    for (const [name, prop] of Object.entries(schema.properties ?? {})) {
      const type = Array.isArray(prop?.type) ? prop.type.find((t) => t !== 'null') : prop?.type
      if (type) out[name] = type
    }
    return out
  } catch {
    return {}
  }
}

/**
 * One CSV cell back to a value, by the field's schema type: numbers and
 * yes/no become numbers and booleans, an object or a list is read as JSON,
 * text stays text. Without a type, a cell that is JSON (`{…}`, `[…]`) is read
 * as JSON and the rest stays text. An empty cell is left out of the record.
 */
export function cellValue(cell: string, type: string | undefined): {value?: unknown; error?: string} {
  if (cell === '') return {}
  switch (type) {
    case 'integer':
    case 'number': {
      const n = Number(cell)
      return Number.isFinite(n) && (type === 'number' || Number.isInteger(n))
        ? {value: n}
        : {error: `"${cell}" is not ${type === 'integer' ? 'a whole number' : 'a number'}`}
    }
    case 'boolean': {
      const v = cell.trim().toLowerCase()
      if (v === 'true' || v === 'yes' || v === '1') return {value: true}
      if (v === 'false' || v === 'no' || v === '0') return {value: false}
      return {error: `"${cell}" is not yes/no (true or false)`}
    }
    case 'object':
    case 'array':
      try {
        return {value: JSON.parse(cell)}
      } catch {
        return {error: `"${cell.slice(0, 40)}" is not JSON`}
      }
    case 'string':
      return {value: cell}
    default: {
      const t = cell.trim()
      if ((t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']'))) {
        try {
          return {value: JSON.parse(t)}
        } catch {
          return {value: cell}
        }
      }
      return {value: cell}
    }
  }
}

export interface ParsedRecords {
  records: JsonRecord[]
  /** Rows that could not be read, with the line they came from. */
  problems: Array<{line: number; message: string}>
}

/**
 * A file's records. JSON: one array of objects. JSONL: one object per line.
 * CSV: a header row; `_meta.*` columns are left out (the server writes those);
 * `_id` is kept, so an exported file imports back with the same ids.
 */
export async function readRecords(path: string, format: RecordFormat, types: FieldTypes = {}): Promise<ParsedRecords> {
  const text = await readFile(path, 'utf8')
  const problems: ParsedRecords['problems'] = []

  if (format === 'json') {
    const parsed = JSON.parse(text.replace(/^\uFEFF/, '')) as unknown
    if (!Array.isArray(parsed)) throw new Error('The JSON file must hold one array of records.')
    const records: JsonRecord[] = []
    parsed.forEach((item, i) => {
      if (item && typeof item === 'object' && !Array.isArray(item)) records.push(withoutMeta(item as JsonRecord))
      else problems.push({line: i + 1, message: 'not an object'})
    })
    return {records, problems}
  }

  if (format === 'jsonl') {
    const records: JsonRecord[] = []
    text.replace(/^\uFEFF/, '').split(/\r?\n/).forEach((line, i) => {
      if (!line.trim()) return
      try {
        const item = JSON.parse(line) as unknown
        if (item && typeof item === 'object' && !Array.isArray(item)) records.push(withoutMeta(item as JsonRecord))
        else problems.push({line: i + 1, message: 'not an object'})
      } catch {
        problems.push({line: i + 1, message: 'not JSON'})
      }
    })
    return {records, problems}
  }

  const rows = parseCsv(text)
  const [header, ...data] = rows
  if (!header) return {records: [], problems}
  const records: JsonRecord[] = []
  data.forEach((row, i) => {
    const record: JsonRecord = {}
    const errors: string[] = []
    header.forEach((column, c) => {
      const name = column.trim()
      if (!name || name.startsWith('_meta.')) return
      const {value, error} = cellValue(row[c] ?? '', name === '_id' ? 'string' : types[name])
      if (error) errors.push(`${name}: ${error}`)
      else if (value !== undefined) record[name] = value
    })
    if (errors.length > 0) problems.push({line: i + 2, message: errors.join('; ')})
    else records.push(record)
  })
  return {records, problems}
}

/** The server writes `_meta`; a record sent with it would be refused or overwritten. */
function withoutMeta(record: JsonRecord): JsonRecord {
  if (!('_meta' in record)) return record
  const {_meta: _ignored, ...rest} = record
  return rest
}

export function batches<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/** Stops a stream and waits until its file is closed, so the file can be removed after it. */
function abortStream(stream: NodeJS.WritableStream & {destroy: () => void; closed?: boolean; once: (e: string, f: () => void) => unknown}): Promise<void> {
  if (stream.closed) return Promise.resolve()
  return new Promise((resolve) => {
    stream.once('close', () => resolve())
    stream.destroy()
  })
}

function closeStream(stream: NodeJS.WritableStream & {once: (e: string, f: (err?: Error) => void) => unknown}): Promise<void> {
  return new Promise((resolve, reject) => {
    stream.once('error', reject)
    stream.end(() => resolve())
  })
}
