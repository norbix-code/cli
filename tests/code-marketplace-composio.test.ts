import {runCommand} from '@oclif/test'
import {Readable} from 'node:stream'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {formatCategories, formatDiscovery, parseSource} from '../src/lib/marketplace.js'
import {envListAnswer} from './_env.js'

/**
 * The Composio part of `norbix code marketplace` (campaign "Composio in the
 * Code Marketplace", item 10): categories, discover, browse by source and
 * tag, the catalog's prefix and paging, and the Composio key of
 * `code integration save`. Run the way a user types them, through oclif and
 * the real `@norbix.ai/ts` transport with `fetch` replaced: nothing leaves
 * the process and Composio is never called.
 */

interface Call {
  method: string
  path: string
  query: URLSearchParams
  body?: Record<string, unknown>
}

let calls: Call[]
let realFetch: typeof globalThis.fetch
let answer: unknown
let printed: string[]
const out = () => printed.join('\n')
const realStdin = Object.getOwnPropertyDescriptor(process, 'stdin')!
const realKey = process.env.COMPOSIO_API_KEY

/** What the next command reads from stdin (not a terminal). */
function pipeStdin(text: string): void {
  Object.defineProperty(process, 'stdin', {value: Readable.from([text]), configurable: true})
}

beforeEach(() => {
  printed = []
  vi.spyOn(console, 'log').mockImplementation((...parts: unknown[]) => {
    printed.push(parts.join(' '))
  })
  calls = []
  answer = {ok: true}
  delete process.env.COMPOSIO_API_KEY
  realFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const envList = envListAnswer(input, init)
    if (envList) return envList
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    calls.push({
      method: init?.method ?? 'GET',
      path: url.pathname,
      query: url.searchParams,
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined,
    })
    return new Response(JSON.stringify(answer), {status: 200, headers: {'Content-Type': 'application/json'}})
  }) as typeof globalThis.fetch
})

afterEach(() => {
  vi.restoreAllMocks()
  globalThis.fetch = realFetch
  Object.defineProperty(process, 'stdin', realStdin)
  if (realKey === undefined) delete process.env.COMPOSIO_API_KEY
  else process.env.COMPOSIO_API_KEY = realKey
})

const globalArgs = ['--project', 'test-project', '--api-key', 'test-api-key', '--region', 'nb-eu-germany']
const M = '/v3/code/marketplace'
const mp = (...args: string[]) => runCommand(['code', 'marketplace', ...args, ...globalArgs])

/** Route 31 as the gateway answers it (item 7b's seeded catalog, shortened). */
const CATEGORIES = {
  totalListings: 29,
  categories: [
    {key: 'email', title: 'Email', description: 'Send and read email', listings: 4, connected: 1, ready: 1},
    {key: 'database', title: 'Database', description: 'Records', listings: 2, connected: 0, ready: 0},
  ],
}

/** Route 32 for category=email after Enable + sign-in + one added function (item 7b's L4 answer, shortened). */
const DISCOVER_EMAIL = {
  ready: [
    {state: 'Ready', source: 'Composio', vendor: 'gmail', title: 'Gmail', listingViewId: 'ml_composio_gmail_v1', integrationViewId: 'int_g1', functionViewId: 'func_f1', toolKey: 'GMAIL_FETCH_EMAILS', readOnly: true, nextStep: 'Invoke', missing: [], tools: []},
  ],
  onConnection: [
    {state: 'OnConnection', source: 'Composio', vendor: 'gmail', title: 'Gmail', listingViewId: 'ml_composio_gmail_v1', integrationViewId: 'int_g1', toolKey: 'GMAIL_SEND_EMAIL', nextStep: 'AddFunction', missing: [], tools: []},
  ],
  notConnected: [
    {state: 'NotConnected', source: 'Mcp', vendor: 'gmail', title: 'Gmail (MCP)', listingViewId: 'ml_gmail_mcp_v1', nextStep: 'Enable', missing: ['SignIn'], tools: [{key: 'search_threads', readOnly: true}], moreTools: 4},
  ],
  hasMore: true,
  startingAfter: 'eyJyIjoiMSJ9',
}

describe('norbix code marketplace categories', () => {
  it('→ GET /code/marketplace/categories with no query; prints the table and the total the host reports', async () => {
    answer = CATEGORIES
    const {error} = await mp('categories')

    expect(error).toBeUndefined()
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({method: 'GET', path: `${M}/categories`, body: undefined})
    expect([...calls[0]!.query.keys()]).toEqual([])
    expect(out()).toContain('KEY       TITLE     LISTINGS  CONNECTED  READY')
    expect(out()).toContain('email     Email     4         1          1')
    expect(out()).toContain('This host shows 29 listings in all')
    expect(out()).toContain('Next: norbix code marketplace discover --category <key>')
  })

  it('--json returns the answer as it came', async () => {
    answer = CATEGORIES
    const {result} = await mp('categories', '--json')
    expect(result).toEqual(CATEGORIES)
  })

  it('the total is the host\'s number, never a fixed one', () => {
    expect(formatCategories({totalListings: 1234, categories: [{key: 'crm', listings: 1}]})).toContain('This host shows 1234 listings')
    expect(formatCategories({totalListings: 0, categories: []})).toBe('No categories. This host shows 0 listings.')
  })
})

describe('norbix code marketplace discover', () => {
  it('--category → GET /discover?category=…; prints the three groups with next step, missing and the paging token', async () => {
    answer = DISCOVER_EMAIL
    const {error} = await mp('discover', '--category', 'email', '--page-size', '10')

    expect(error).toBeUndefined()
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({method: 'GET', path: `${M}/discover`, body: undefined})
    expect(Object.fromEntries(calls[0]!.query)).toEqual({category: 'email', pageSize: '10'})
    expect(out()).toBe(
      [
        'Ready — call it (1)',
        '  Gmail · GMAIL_FETCH_EMAILS (Composio, gmail) read-only',
        '    next: Invoke  ids: func_f1  int_g1  ml_composio_gmail_v1',
        'On a connection — add it as a function first (1)',
        '  Gmail · GMAIL_SEND_EMAIL (Composio, gmail)',
        '    next: AddFunction  ids: int_g1  ml_composio_gmail_v1',
        'Not connected — enable the listing first (1)',
        '  Gmail (MCP) (Mcp, gmail)',
        '    next: Enable  missing: SignIn  ids: ml_gmail_mcp_v1',
        '    tools: search_threads (read) +4 more',
        '',
        'More: add --starting-after eyJyIjoiMSJ9',
      ].join('\n'),
    )
  })

  it('--vendor with --starting-after → vendor and startingAfter in the query; --json returns the answer', async () => {
    answer = DISCOVER_EMAIL
    const {result, error} = await mp('discover', '--vendor', 'hubspot', '--starting-after', 'tok_1', '--json')

    expect(error).toBeUndefined()
    expect(Object.fromEntries(calls[0]!.query)).toEqual({vendor: 'hubspot', startingAfter: 'tok_1'})
    expect(result).toEqual(DISCOVER_EMAIL)
  })

  it('needs exactly one of --category or --vendor, checked before any call', async () => {
    const both = await mp('discover', '--category', 'email', '--vendor', 'gmail')
    expect(both.error?.message).toContain('exactly one of --category or --vendor')
    const neither = await mp('discover')
    expect(neither.error?.message).toContain('exactly one of --category or --vendor')
    expect(calls).toHaveLength(0)
  })

  it('--page-size outside 1-50 is refused before any call', async () => {
    const {error} = await mp('discover', '--category', 'email', '--page-size', '51')
    expect(error).toBeDefined()
    expect(calls).toHaveLength(0)
  })

  it('empty groups still print their heading, and no token line', () => {
    expect(formatDiscovery({ready: [], onConnection: [], notConnected: [], hasMore: false})).toBe(
      'Ready — call it (0)\nOn a connection — add it as a function first (0)\nNot connected — enable the listing first (0)',
    )
  })
})

describe('norbix code marketplace listings — sources, tags and paging', () => {
  it('--source composio --tag email --starting-after → sources=Composio, tags=email, startingAfter in the query', async () => {
    const {error} = await mp('listings', '--source', 'composio', '--source', 'MCP', '--tag', 'email', '--starting-after', 'tok_2')

    expect(error).toBeUndefined()
    expect(calls[0]).toMatchObject({method: 'GET', path: `${M}/listings`})
    expect(calls[0]!.query.getAll('sources')).toEqual(['Composio', 'Mcp'])
    expect(calls[0]!.query.getAll('tags')).toEqual(['email'])
    expect(calls[0]!.query.get('startingAfter')).toBe('tok_2')
  })

  it('an unknown --source is refused before any call', async () => {
    const {error} = await mp('listings', '--source', 'zapier')
    expect(error?.message).toContain('--source "zapier" is not a listing source')
    expect(calls).toHaveLength(0)
    expect(parseSource(' Norbix ')).toBe('Norbix')
  })
})

describe('norbix code marketplace connections catalog — prefix and paging', () => {
  const CONNECTION = 'int_g1'

  it('--prefix, --page-size, --starting-after → in the query; hasMore prints the next command', async () => {
    answer = {functions: [{functionKey: 'GMAIL_SEND_EMAIL', displayName: 'Send email'}, {functionKey: 'GMAIL_SEND_DRAFT', displayName: 'Send draft'}], hasMore: true}
    const {error} = await mp('connections', 'catalog', CONNECTION, '--prefix', 'gmail_send', '--page-size', '2', '--starting-after', 'GMAIL_REPLY')

    expect(error).toBeUndefined()
    expect(calls[0]).toMatchObject({method: 'GET', path: `${M}/integrations/${CONNECTION}/catalog`})
    expect(Object.fromEntries(calls[0]!.query)).toEqual({prefix: 'gmail_send', pageSize: '2', startingAfter: 'GMAIL_REPLY'})
    expect(out()).toBe(
      'GMAIL_SEND_EMAIL — Send email\nGMAIL_SEND_DRAFT — Send draft\n\n' +
        `More: norbix code marketplace connections catalog ${CONNECTION} --prefix gmail_send --page-size 2 --starting-after GMAIL_SEND_DRAFT`,
    )
  })

  it('a prefix that matches nothing says so', async () => {
    answer = {functions: [], hasMore: false}
    await mp('connections', 'catalog', CONNECTION, '--prefix', 'NOPE')
    expect(out()).toBe('No function of the listing starts with "NOPE".')
  })
})

describe('norbix code marketplace listing-tools — a listing\'s tools before any connection', () => {
  const LISTING = 'ml_composio_gmail_v1'

  it('--prefix, --page-size, --starting-after → in the query; hasMore prints the total and the next command', async () => {
    answer = {
      tools: [
        {key: 'GMAIL_FETCH_EMAILS', name: 'Fetch emails', description: 'Read messages', readOnly: true},
        {key: 'GMAIL_FETCH_MESSAGE', name: 'Fetch message', readOnly: false},
      ],
      total: 5,
      hasMore: true,
    }
    const {error} = await mp('listing-tools', LISTING, '--prefix', 'gmail_fetch', '--page-size', '2', '--starting-after', 'GMAIL_A')

    expect(error).toBeUndefined()
    expect(calls[0]).toMatchObject({method: 'GET', path: `${M}/listings/${LISTING}/tools`, body: undefined})
    expect(Object.fromEntries(calls[0]!.query)).toEqual({prefix: 'gmail_fetch', pageSize: '2', startingAfter: 'GMAIL_A'})
    expect(out()).toBe(
      'GMAIL_FETCH_EMAILS — Fetch emails — read-only — Read messages\nGMAIL_FETCH_MESSAGE — Fetch message\n\n' +
        `5 in all. More: norbix code marketplace listing-tools ${LISTING} --prefix gmail_fetch --page-size 2 --starting-after GMAIL_FETCH_MESSAGE`,
    )
  })

  it('a listing with no query flags sends no query; --json returns the answer as it came', async () => {
    answer = {tools: [{key: 'db.find', name: 'Find records', readOnly: true}], total: 1, hasMore: false}
    const {result} = await mp('listing-tools', 'ml_norbix_database_v1', '--json')
    expect(calls[0]).toMatchObject({method: 'GET', path: `${M}/listings/ml_norbix_database_v1/tools`})
    expect([...calls[0]!.query.keys()]).toEqual([])
    expect(result).toEqual(answer)
  })

  it('a prefix that matches nothing says so', async () => {
    answer = {tools: [], total: 0, hasMore: false}
    await mp('listing-tools', LISTING, '--prefix', 'NOPE')
    expect(out()).toBe('No tool of the listing starts with "NOPE".')
  })

  it('--page-size outside 1-100 is refused before any call', async () => {
    const {error} = await mp('listing-tools', LISTING, '--page-size', '101')
    expect(error?.message).toMatch(/100/)
    expect(calls).toEqual([])
  })
})

describe('norbix code integration save --provider Composio — the key never comes from an argument', () => {
  const save = (...args: string[]) => runCommand(['code', 'integration', 'save', '--provider', 'composio', ...args, ...globalArgs])

  it('--api-key-stdin reads the key from stdin (trimmed) and sends it in the body, never in the URL or the output', async () => {
    pipeStdin('ck_live_123\n')
    answer = {id: 'int_c1'}
    const {error} = await save('--name', 'Composio', '--api-key-stdin')

    expect(error).toBeUndefined()
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({method: 'POST', path: '/v3/code/integrations'})
    expect(calls[0]!.body).toMatchObject({integration: {provider: 'Composio', integrationName: 'Composio', isEnabled: true, apiKey: 'ck_live_123'}})
    expect(calls[0]!.query.toString()).not.toContain('ck_live')
    expect(out()).not.toContain('ck_live')
  })

  it('without --api-key-stdin the key comes from COMPOSIO_API_KEY', async () => {
    process.env.COMPOSIO_API_KEY = 'ck_env_456'
    const {error} = await save('--name', 'Composio')

    expect(error).toBeUndefined()
    expect((calls[0]!.body?.integration as Record<string, unknown>).apiKey).toBe('ck_env_456')
  })

  it('a new Composio integration with no key is refused before any call', async () => {
    const {error} = await save('--name', 'Composio')
    expect(error?.message).toContain('A new Composio integration needs its key')
    expect(calls).toHaveLength(0)
  })

  it('an update (--id) with no key keeps the stored one: no apiKey in the body', async () => {
    const {error} = await save('--id', 'int_c1', '--name', 'Composio-main')
    expect(error).toBeUndefined()
    expect(calls[0]!.body?.integration).toMatchObject({integrationId: 'int_c1', integrationName: 'Composio-main'})
    expect(calls[0]!.body?.integration).not.toHaveProperty('apiKey')
  })

  it('a key inside --config is refused: it would sit in the shell history like an argument', async () => {
    const {error} = await save('--config', '{"apiKey":"ck_typed"}')
    expect(error?.message).toContain('never read from --config')
    expect(calls).toHaveLength(0)
  })

  it('--api-key-stdin is for Composio only, and cannot share stdin with --config -', async () => {
    const other = await runCommand(['code', 'integration', 'save', '--provider', 'AwsLambda', '--api-key-stdin', ...globalArgs])
    expect(other.error?.message).toContain('--api-key-stdin is for --provider Composio only')
    const both = await save('--api-key-stdin', '--config', '-')
    expect(both.error?.message).toContain('both want stdin')
    expect(calls).toHaveLength(0)
  })

  it('an empty stdin is refused', async () => {
    pipeStdin('  \n')
    const {error} = await save('--api-key-stdin')
    expect(error?.message).toContain('read an empty key')
    expect(calls).toHaveLength(0)
  })

  it('--dry-run sends nothing and shows the key as ***', async () => {
    pipeStdin('ck_live_789')
    const {error} = await save('--name', 'Composio', '--api-key-stdin', '--dry-run')

    expect(error).toBeUndefined()
    expect(calls).toHaveLength(0)
    expect(out()).toContain('"apiKey": "***"')
    expect(out()).not.toContain('ck_live_789')
  })
})
