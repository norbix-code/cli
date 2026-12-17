import {runCommand} from '@oclif/test'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {envListAnswer} from './_env.js'

/**
 * `norbix support list --for-project <pr_…> --needs-you`: the two filters of
 * GET /support/cases (gateway home-health-support, 2417b6c8b) go out as the
 * `projectId` and `needsCustomer` query values; without the flags the list
 * sends neither. Run through oclif and the real `@norbix.ai/ts` transport with
 * `fetch` replaced, so nothing leaves the process.
 */

interface Call {
  method: string
  path: string
  query: URLSearchParams
}

let calls: Call[]
let realFetch: typeof globalThis.fetch

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  calls = []
  realFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const envList = envListAnswer(input, init)
    if (envList) return envList
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    calls.push({method: init?.method ?? 'GET', path: url.pathname, query: url.searchParams})
    return new Response(JSON.stringify({result: [], totalCount: 0}), {
      status: 200,
      headers: {'Content-Type': 'application/json'},
    })
  }) as typeof globalThis.fetch
})

afterEach(() => {
  vi.restoreAllMocks()
  globalThis.fetch = realFetch
})

const globalArgs = ['--project', 'test-project', '--api-key', 'test-api-key', '--region', 'nb-eu-germany']
const PR = 'pr_3dmq99Q8Qqk93jitChgNGW'

async function send(argv: string[]): Promise<Call> {
  const {error} = await runCommand([...argv, ...globalArgs])
  expect(error).toBeUndefined()
  const call = calls.find((c) => c.path.endsWith('/support/cases'))
  expect(call, `no GET /support/cases in ${JSON.stringify(calls.map((c) => c.path))}`).toBeDefined()
  return call!
}

describe('norbix support list filters', () => {
  it('without flags sends neither filter', async () => {
    const call = await send(['support', 'list'])
    expect(call.method).toBe('GET')
    expect(call.query.has('projectId')).toBe(false)
    expect(call.query.has('needsCustomer')).toBe(false)
  })

  it('--for-project and --needs-you go out as projectId and needsCustomer=true', async () => {
    const call = await send(['support', 'list', '--for-project', PR, '--needs-you'])
    expect(call.method).toBe('GET')
    expect(call.query.get('projectId')).toBe(PR)
    expect(call.query.get('needsCustomer')).toBe('true')
  })
})
