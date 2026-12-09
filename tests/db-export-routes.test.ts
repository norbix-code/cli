import {runCommand} from '@oclif/test'
import {mkdtempSync, readFileSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'

import {defaultExportFile, renderExport, renderExports} from '../src/lib/exports.js'
import {envListAnswer} from './_env.js'

/**
 * Database list export (gateway feat/records-export): `db export`, `db exports`,
 * `db exports get|delete` through oclif and the real `@norbix.ai/ts` transport —
 * verb, path and body of each request, the wait for Completed / Failed, and the
 * download of downloadUrl without the bearer token. `fetch` is replaced, so
 * nothing leaves the process.
 */

interface Call {
  method: string
  url: string
  path: string
  query: URLSearchParams
  headers: Headers
  body?: Record<string, unknown>
}

const EXPORT_ID = 'exp_4xQm2Rk7TzVbN1cLp9WsAe'
const DOWNLOAD = 'https://files.example.test/exports/sch_1/x.csv?sig=abc'
const BASE = '/v3/database/collections/orders/exports'

let calls: Call[]
/** The answers of GET …/exports/{id}, in order (the last repeats). */
let runs: Record<string, unknown>[]
let reads: number
let realFetch: typeof globalThis.fetch
let dir: string

function run(status: string, extra: Record<string, unknown> = {}) {
  return {id: EXPORT_ID, format: 'csv', scope: 'all', status, totalExported: 0, ...extra}
}

beforeEach(() => {
  calls = []
  runs = [run('Completed', {totalExported: 2, downloadUrl: DOWNLOAD})]
  reads = 0
  dir = mkdtempSync(join(tmpdir(), 'nbx-export-'))
  realFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const envList = envListAnswer(input, init)
    if (envList) return envList
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const url = new URL(href)
    const method = init?.method ?? 'GET'
    calls.push({
      method,
      url: href,
      path: url.pathname,
      query: url.searchParams,
      headers: new Headers(init?.headers),
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined,
    })
    if (href === DOWNLOAD) return new Response('_id,name\r\n1,Ann\r\n', {status: 200})
    let answer: unknown = {}
    if (method === 'POST') answer = {id: EXPORT_ID}
    else if (method === 'GET' && url.pathname === `${BASE}/${EXPORT_ID}`) answer = {result: runs[Math.min(reads++, runs.length - 1)]}
    else if (method === 'GET' && url.pathname === BASE) answer = {result: {items: [run('Completed', {totalExported: 2})], hasMore: false}}
    return new Response(JSON.stringify(answer), {status: 200, headers: {'Content-Type': 'application/json'}})
  }) as typeof globalThis.fetch
})

afterEach(() => {
  globalThis.fetch = realFetch
  rmSync(dir, {recursive: true, force: true})
})

const projectArgs = ['--project', 'test-project', '--api-key', 'test-api-key', '--region', 'nb-eu-germany']
const hubCalls = () => calls.filter((c) => c.path.startsWith('/v3/'))

describe('db export', () => {
  it('creates the run, reads it until Completed and downloads the file without the bearer token', async () => {
    const out = join(dir, 'orders.csv')
    const {error} = await runCommand([
      'db', 'export', 'orders', '--format', 'csv', '--filter', '{"status":"paid"}', '--contact-id', 'ct_1', '--out', out, ...projectArgs,
    ])
    expect(error).toBeUndefined()

    const [create, read] = hubCalls()
    expect([create?.method, create?.path]).toEqual(['POST', BASE])
    expect(create?.body).toMatchObject({format: 'csv', filter: '{"status":"paid"}', contactId: 'ct_1'})
    expect([read?.method, read?.path]).toEqual(['GET', `${BASE}/${EXPORT_ID}`])

    const download = calls.find((c) => c.url === DOWNLOAD)
    expect(download?.method).toBe('GET')
    expect(download?.headers.get('Authorization')).toBeNull()
    expect(readFileSync(out, 'utf8')).toBe('_id,name\r\n1,Ann\r\n')
  })

  it('answers the finished run with savedTo, without the download link', async () => {
    const out = join(dir, 'o.csv')
    const {result, error} = await runCommand(['db', 'export', 'orders', '--out', out, '--json', ...projectArgs])
    expect(error).toBeUndefined()
    const doc = result as Record<string, unknown>
    expect(doc).toMatchObject({id: EXPORT_ID, status: 'Completed', totalExported: 2, savedTo: out})
    expect('downloadUrl' in doc).toBe(false)
  })

  it('--no-wait prints the id and reads nothing', async () => {
    const {result, error} = await runCommand(['db', 'export', 'orders', '--no-wait', '--json', ...projectArgs])
    expect(error).toBeUndefined()
    expect(result).toMatchObject({id: EXPORT_ID, status: 'Created'})
    expect(hubCalls().map((c) => c.method)).toEqual(['POST'])
  })

  it('a Failed run exits non-zero with the reason and downloads nothing', async () => {
    runs = [run('Processing', {totalExported: 1}), run('Failed', {failureReason: 'Files module is off'})]
    const {error} = await runCommand(['db', 'export', 'orders', '--format', 'json', ...projectArgs])
    expect(error?.message).toContain('Files module is off')
    expect(hubCalls()[0]?.body).toMatchObject({format: 'json'})
    expect(calls.some((c) => c.url === DOWNLOAD)).toBe(false)
  }, 10_000)

  it('--dry-run stops before the POST: nothing is sent, nothing is read or downloaded', async () => {
    const {error} = await runCommand(['db', 'export', 'orders', '--format', 'json', '--dry-run', ...projectArgs])
    expect(error).toBeUndefined()
    expect(calls.filter((c) => c.path.includes('/exports') || c.url === DOWNLOAD)).toHaveLength(0)
  })

  it('refuses a filter that is not JSON before sending anything', async () => {
    const {error} = await runCommand(['db', 'export', 'orders', '--filter', '{status:', ...projectArgs])
    expect(error?.message).toContain('--filter is not valid JSON')
    expect(hubCalls()).toHaveLength(0)
  })
})

describe('db exports', () => {
  it('lists the runs: GET with the paging in the query', async () => {
    const {result, error} = await runCommand(['db', 'exports', 'orders', '--page-size', '10', ...projectArgs])
    expect(error).toBeUndefined()
    expect([hubCalls()[0]?.method, hubCalls()[0]?.path]).toEqual(['GET', BASE])
    expect(hubCalls()[0]?.query.get('pageSize')).toBe('10')
    expect(result).toMatchObject({result: {items: [{id: EXPORT_ID}]}})
  })

  it('get: GET one run with its download link', async () => {
    const {result, error} = await runCommand(['db', 'exports', 'get', 'orders', EXPORT_ID, ...projectArgs])
    expect(error).toBeUndefined()
    expect([hubCalls()[0]?.method, hubCalls()[0]?.path]).toEqual(['GET', `${BASE}/${EXPORT_ID}`])
    expect(result).toMatchObject({result: {downloadUrl: DOWNLOAD}})
    expect(renderExport((result as {result: never}).result)).toContain(DOWNLOAD)
  })

  it('delete: DELETE the run with --yes', async () => {
    const {error} = await runCommand(['db', 'exports', 'delete', 'orders', EXPORT_ID, '--yes', ...projectArgs])
    expect(error).toBeUndefined()
    expect([hubCalls()[0]?.method, hubCalls()[0]?.path]).toEqual(['DELETE', `${BASE}/${EXPORT_ID}`])
  })

  it('delete without --yes in a non-interactive shell sends nothing', async () => {
    const {error} = await runCommand(['db', 'exports', 'delete', 'orders', EXPORT_ID, ...projectArgs])
    expect(error?.message).toContain('Confirmation required')
    expect(hubCalls()).toHaveLength(0)
  })
})

describe('export helpers', () => {
  it('names the file after the collection and the run', () => {
    expect(defaultExportFile('orders', EXPORT_ID, 'csv')).toBe(`./orders-${EXPORT_ID}.csv`)
    expect(defaultExportFile('a/b', EXPORT_ID, 'json')).toBe(`./a_b-${EXPORT_ID}.json`)
  })

  it('renders runs as text', () => {
    expect(renderExports([])).toBe('No exports yet.')
    expect(renderExport(run('Failed', {failureReason: 'boom'}) as never)).toContain('Failed: boom')
  })
})
