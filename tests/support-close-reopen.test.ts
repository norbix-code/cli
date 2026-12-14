import {runCommand} from '@oclif/test'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {envListAnswer} from './_env.js'

/**
 * sup_6GHjxyB8CJhP3tMhqDMrI8: our replies ask the customer to "confirm here", but the CLI had no way to
 * close or reopen a case. `norbix support close` / `reopen` call the gateway's customer routes
 * (POST /support/cases/{id}/close, /reopen). The case is read first: a case whose status does not allow
 * the step gets a plain answer and nothing is sent. Run through oclif and the real @norbix.ai/ts
 * transport with `fetch` replaced; nothing leaves the process.
 */

interface Call {
  method: string
  path: string
  body?: Record<string, unknown>
}

let calls: Call[]
let realFetch: typeof globalThis.fetch
let status: string
let failWith: {code: string; message: string} | undefined
let printed: string[]

const CASE = 'sup_6GHj'
const C = `/v3/support/cases/${CASE}`
const globalArgs = ['--project', 'test-project', '--api-key', 'test-api-key', '--region', 'nb-eu-germany']

beforeEach(() => {
  printed = []
  vi.spyOn(console, 'log').mockImplementation((...parts: unknown[]) => {
    printed.push(parts.join(' '))
  })
  calls = []
  status = 'Resolved'
  failWith = undefined
  realFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const envList = envListAnswer(input, init)
    if (envList) return envList
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const method = init?.method ?? 'GET'
    calls.push({method, path: url.pathname, body: typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined})
    const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), {status: code, headers: {'Content-Type': 'application/json'}})
    if (method === 'GET') return json({result: {case: {viewId: CASE, status, subject: 'Policies'}, messages: []}})
    if (failWith && /\/(close|reopen)$/.test(url.pathname)) {
      return json({responseStatus: {errorCode: failWith.code, message: failWith.message, errors: [{errorCode: failWith.code, message: failWith.message}]}}, 400)
    }

    return json({})
  }) as typeof globalThis.fetch
})

afterEach(() => {
  vi.restoreAllMocks()
  globalThis.fetch = realFetch
})

const writes = () => calls.filter((c) => c.method !== 'GET')

describe('norbix support close', () => {
  it('closes a resolved case: reads it, then POST /close', async () => {
    const {error} = await runCommand(['support', 'close', CASE, ...globalArgs])
    expect(error).toBeUndefined()
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([`GET ${C}`, `POST ${C}/close`])
    expect(printed.join('\n')).toContain(`Case ${CASE} closed`)
  })

  it('--message adds the words to the case first, then closes it', async () => {
    const {error} = await runCommand(['support', 'close', CASE, '--message', '"Works now, thank you"', ...globalArgs])
    expect(error).toBeUndefined()
    expect(writes().map((c) => c.path)).toEqual([`${C}/messages`, `${C}/close`])
    expect(writes()[0]?.body).toMatchObject({message: 'Works now, thank you'})
  })

  it('a case that is not resolved yet is not closed: a plain answer, nothing sent', async () => {
    status = 'WaitingOnCustomer'
    const {error} = await runCommand(['support', 'close', CASE, '--message', 'ok', ...globalArgs])
    expect(error?.message).toContain(`Case ${CASE} is waiting on you, not resolved`)
    expect((error as {hint?: string}).hint ?? '').toContain('norbix support reply')
    expect(writes()).toEqual([])
  })

  it('a closed case says it is closed already', async () => {
    status = 'Closed'
    const {error} = await runCommand(['support', 'close', CASE, ...globalArgs])
    expect(error?.message).toContain(`Case ${CASE} is closed already`)
    expect(writes()).toEqual([])
  })

  it('the gateway refusing the step (status changed meanwhile) is explained too', async () => {
    failWith = {code: 'CM-ERRORS-SUPPORT-002', message: `Support case ${CASE} cannot move from InProgress to Closed`}
    const {error} = await runCommand(['support', 'close', CASE, ...globalArgs])
    expect(error?.message).toContain('Only a resolved case can be closed')
    expect((error as {code?: string}).code).toBe('CM-ERRORS-SUPPORT-002')
  })
})

describe('norbix support reopen', () => {
  it('reopens a resolved or closed case with the reason: POST /reopen {reason}', async () => {
    for (const s of ['Resolved', 'Closed']) {
      calls = []
      status = s
      const {error} = await runCommand(['support', 'reopen', CASE, '--message', '"It fails again since 09:00 UTC"', ...globalArgs])
      expect(error).toBeUndefined()
      expect(writes()).toEqual([{method: 'POST', path: `${C}/reopen`, body: expect.objectContaining({reason: 'It fails again since 09:00 UTC'})}])
      expect(printed.join('\n')).toContain(`Case ${CASE} reopened`)
    }
  })

  it('needs --message (it lands on the case)', async () => {
    const {error} = await runCommand(['support', 'reopen', CASE, ...globalArgs])
    expect(error?.message).toContain('Missing required flag message')
    expect(calls).toEqual([])
  })

  it('a case that is still open is not reopened: a plain answer, nothing sent', async () => {
    status = 'InProgress'
    const {error} = await runCommand(['support', 'reopen', CASE, '--message', 'again', ...globalArgs])
    expect(error?.message).toContain(`Case ${CASE} is still open (in progress)`)
    expect((error as {hint?: string}).hint ?? '').toContain('norbix support reply')
    expect(writes()).toEqual([])
  })

  it('past the 30 days after closing, the gateway answer says to open a new case', async () => {
    status = 'Closed'
    failWith = {code: 'CM-ERRORS-SUPPORT-008', message: `Support case ${CASE} can no longer be reopened — the 30-day window has passed`}
    const {error} = await runCommand(['support', 'reopen', CASE, '--message', 'again', ...globalArgs])
    expect(error?.message).toContain('more than 30 days ago')
    expect((error as {hint?: string}).hint ?? '').toContain('norbix support report')
  })
})

describe('norbix schema --json lists both commands', () => {
  it('support:close and support:reopen are in the schema', async () => {
    await runCommand(['schema', '--json'])
    const stdout = printed.join('\n')
    const ids = (JSON.parse(stdout) as {commands: Array<{id: string}>}).commands.map((c) => c.id)
    expect(ids).toEqual(expect.arrayContaining(['support close', 'support reopen']))
  })
})
