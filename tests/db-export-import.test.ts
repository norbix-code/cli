import {existsSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

import {runCommand} from '@oclif/test'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'

import {
  cellValue,
  exportRecords,
  fieldTypesOf,
  formatOfPath,
  pages,
  parseCsv,
  readRecords,
  type RecordPage,
} from '../src/lib/records-io.js'
import {envListAnswer} from './_env.js'

/**
 * `db export` / `db import` — a list export and import done by the CLI with
 * the normal find and insert-many calls (no server export). `fetch` is
 * replaced: two pages of records, a schema with typed fields, an insert-many
 * that records what it was sent.
 */

const COL = 'orders'
const globalArgs = ['--project', 'test-project', '--api-key', 'test-api-key', '--region', 'nb-eu-germany']
const dir = mkdtempSync(join(tmpdir(), 'norbix-db-export-'))

const PAGE_1 = [
  {_id: '65f000000000000000000003', title: 'Order, "big"', total: 12.5, paid: true, lines: [{sku: 'a', qty: 2}], _meta: {createdOn: '2026-12-01T10:00:00.000Z', responsibleUserId: 'u1'}},
  {_id: '65f000000000000000000002', title: 'Zoë Ångström', total: 3, paid: false, _meta: {createdOn: '2026-12-01T09:00:00.000Z'}},
]
const PAGE_2 = [{_id: '65f000000000000000000001', title: 'Third', note: 'only here', total: 1, paid: false}]
const DATA_SCHEMA = JSON.stringify({
  type: 'object',
  properties: {title: {type: 'string'}, total: {type: 'number'}, paid: {type: 'boolean'}, lines: {type: 'array'}, note: {type: 'string'}},
})

interface Call {
  method: string
  path: string
  query: URLSearchParams
  body?: Record<string, unknown>
}

let calls: Call[]
let realFetch: typeof globalThis.fetch
let refuseFind = false

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {status, headers: {'Content-Type': 'application/json'}})

beforeEach(() => {
  calls = []
  refuseFind = false
  realFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const envList = envListAnswer(input, init)
    if (envList) return envList
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const method = init?.method ?? 'GET'
    calls.push({method, path: url.pathname, query: url.searchParams, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined})

    if (method === 'GET' && /\/database\/collections\/orders(\/own)?$/.test(url.pathname)) {
      if (refuseFind)
        return json({responseStatus: {errorCode: 'CM-ERRORS-MEMBERSHIP-039', message: "Caller is missing required permission 'database:read'"}}, 403)
      return url.searchParams.get('startingAfter')
        ? json({list: {items: PAGE_2, hasMore: false}})
        : json({list: {items: PAGE_1, hasMore: true, startingAfter: 'cursor-1'}})
    }
    if (method === 'GET' && /\/database\/schemas$/.test(url.pathname))
      return json({list: {items: [{viewId: 'sch_1', schemaName: COL}], hasMore: false}})
    if (method === 'GET' && /\/database\/schemas\/sch_1$/.test(url.pathname))
      return json({item: {viewId: 'sch_1', schemaName: COL, dataSchema: {json: DATA_SCHEMA, fields: []}}})
    return json({})
  }) as typeof globalThis.fetch
})

afterEach(() => {
  globalThis.fetch = realFetch
})

const finds = () => calls.filter((c) => c.method === 'GET' && c.path.includes('/collections/'))
const inserts = () => calls.filter((c) => c.method === 'POST' && c.path.endsWith('/many'))

describe('db export', () => {
  it('pages with the cursor and writes a CSV with every field, _id first and _meta last', async () => {
    const out = join(dir, 'orders.csv')
    const {error} = await runCommand(['db', 'export', COL, '--out', out, '--filter', '{"paid":true}', ...globalArgs])
    expect(error).toBeUndefined()

    expect(finds().map((c) => [c.path, c.query.get('startingAfter'), c.query.get('filter'), c.query.get('allLanguages')])).toEqual([
      ['/v3/database/collections/orders', null, '{"paid":true}', 'true'],
      ['/v3/database/collections/orders', 'cursor-1', '{"paid":true}', 'true'],
    ])
    expect(readFileSync(out, 'utf8')).toBe(
      '\uFEFF_id,title,total,paid,lines,note,_meta.createdOn,_meta.modifiedOn,_meta.responsibleUserId\r\n' +
        '65f000000000000000000003,"Order, ""big""",12.5,true,"[{""sku"":""a"",""qty"":2}]",,2026-12-01T10:00:00.000Z,,u1\r\n' +
        '65f000000000000000000002,Zoë Ångström,3,false,,,2026-12-01T09:00:00.000Z,,\r\n' +
        '65f000000000000000000001,Third,1,false,,only here,,,\r\n',
    )
  })

  it('--own reads the own-records route and JSON keeps the records as they are', async () => {
    const out = join(dir, 'mine.json')
    await runCommand(['db', 'export', COL, '--own', '--out', out, ...globalArgs])
    expect(finds().map((c) => c.path)).toEqual(['/v3/database/collections/orders/own', '/v3/database/collections/orders/own'])
    expect(JSON.parse(readFileSync(out, 'utf8'))).toEqual([...PAGE_1, ...PAGE_2])
  })

  it('a refused read leaves no file behind', async () => {
    refuseFind = true
    const out = join(dir, 'refused.csv')
    const {error} = await runCommand(['db', 'export', COL, '--out', out, ...globalArgs])
    expect(error?.message).toContain('database:read')
    expect(existsSync(out)).toBe(false)
  })
})

describe('db import', () => {
  it('reads CSV cells by the schema types and sends batches; _meta columns stay out', async () => {
    const file = join(dir, 'in.csv')
    writeFileSync(
      file,
      '\uFEFF_id,title,total,paid,lines,_meta.createdOn\r\n' +
        '65f000000000000000000009,"Order, ""big""",12.5,true,"[{""sku"":""a""}]",2026-12-01\r\n' +
        ',Plain,3,no,,\r\n' +
        ',Third,1,false,,\r\n',
    )
    const {error} = await runCommand(['db', 'import', COL, file, '--batch', '2', ...globalArgs])
    expect(error).toBeUndefined()
    expect(inserts().map((c) => JSON.parse(String(c.body?.documents)))).toEqual([
      [
        {_id: '65f000000000000000000009', title: 'Order, "big"', total: 12.5, paid: true, lines: [{sku: 'a'}]},
        {title: 'Plain', total: 3, paid: false},
      ],
      [{title: 'Third', total: 1, paid: false}],
    ])
  })

  it('a row that does not fit the schema stops the import before anything is sent', async () => {
    const file = join(dir, 'bad.csv')
    writeFileSync(file, 'title,total,paid\nGood,1,true\nBad,lots,maybe\n')
    const {error} = await runCommand(['db', 'import', COL, file, ...globalArgs])
    expect(error?.message).toContain('line 3: total: "lots" is not a number; paid: "maybe" is not yes/no (true or false)')
    expect(inserts()).toEqual([])
  })

  it('--check reads the file and sends nothing', async () => {
    const file = join(dir, 'check.jsonl')
    writeFileSync(file, '{"title":"A"}\n{"title":"B","_meta":{"createdOn":"x"}}\n')
    const {error, result} = await runCommand(['db', 'import', COL, file, '--check', ...globalArgs])
    expect(error).toBeUndefined()
    expect(result).toEqual({file, format: 'jsonl', records: 2, batches: 1, first: {title: 'A'}})
    expect(inserts()).toEqual([])
  })
})

describe('records-io', () => {
  it('pages stops on no more, an empty page or a missing cursor', async () => {
    const answers: RecordPage[] = [
      {items: [{a: 1}], hasMore: true, startingAfter: 'c1'},
      {items: [{a: 2}], hasMore: true},
      {items: [{a: 3}], hasMore: false},
    ]
    const seen: Array<string | undefined> = []
    const got: number[] = []
    for await (const page of pages(async (after) => {
      seen.push(after)
      return answers[seen.length - 1]
    }))
      got.push(...page.items.map((r) => r.a as number))
    expect({seen, got}).toEqual({seen: [undefined, 'c1'], got: [1, 2]})
  })

  it('an empty list still gives a header-less CSV, an empty JSON array and an empty JSONL', async () => {
    const empty = async () => ({items: [], hasMore: false})
    const files = Object.fromEntries(
      await Promise.all(
        (['csv', 'json', 'jsonl'] as const).map(async (f) => {
          const path = join(dir, `empty.${f}`)
          await exportRecords(empty, path, f)
          return [f, readFileSync(path, 'utf8')]
        }),
      ),
    )
    expect(files).toEqual({csv: '\uFEFF_id\r\n', json: '[]\n', jsonl: ''})
  })

  it('CSV made by export reads back to the same records (minus _meta)', async () => {
    const path = join(dir, 'round.csv')
    await exportRecords(async () => ({items: PAGE_1, hasMore: false}), path, 'csv')
    const back = await readRecords(path, 'csv', fieldTypesOf(DATA_SCHEMA))
    expect(back).toEqual({
      records: PAGE_1.map(({_meta: _m, ...rest}) => rest),
      problems: [],
    })
  })

  it('a refused page leaves no file and no scratch stream open, in every format', async () => {
    const left: Record<string, boolean> = {}
    for (const f of ['csv', 'json', 'jsonl'] as const) {
      const path = join(dir, `refused-lib.${f}`)
      let calls = 0
      await expect(
        exportRecords(async () => {
          calls++
          if (calls === 2) throw new Error('refused')
          return {items: [{a: 1}], hasMore: true, startingAfter: 'c1'}
        }, path, f),
      ).rejects.toThrow('refused')
      // Give a late file open a moment: it must not bring the file back.
      await new Promise((r) => setTimeout(r, 50))
      left[f] = existsSync(path)
    }
    expect(left).toEqual({csv: false, json: false, jsonl: false})
  })

  it('parseCsv keeps quoted commas, quotes and line breaks', () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi""\nthere"\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"\nthere'],
    ])
  })

  it('cellValue follows the schema type', () => {
    expect([
      cellValue('7', 'integer'),
      cellValue('7.5', 'integer'),
      cellValue('yes', 'boolean'),
      cellValue('{"a":1}', 'object'),
      cellValue('01234', 'string'),
      cellValue('[1,2]', undefined),
      cellValue('', 'string'),
    ]).toEqual([{value: 7}, {error: '"7.5" is not a whole number'}, {value: true}, {value: {a: 1}}, {value: '01234'}, {value: [1, 2]}, {}])
  })

  it('formatOfPath reads the extension', () => {
    expect(['a.csv', 'a.JSONL', 'a.ndjson', 'a.json', 'a'].map(formatOfPath)).toEqual(['csv', 'jsonl', 'jsonl', 'json', 'json'])
  })
})
