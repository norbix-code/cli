import {runCommand} from '@oclif/test'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'
import {envListAnswer} from '../tests/_env.js'

/**
 * A field given in --config reaches the request when its flag is left out.
 * Email, SMS and push campaigns lost `mappedTokens` that way: the server got
 * no binding and the send failed with CM-ERRORS-EMAILS-021.
 */

const globalArgs = ['--project', 'test-project', '--api-key', 'test-api-key', '--region', 'nb-eu-germany']
const binding = {key: 'Recipient.Salutation', value: 'Recipient.Salutation', resolver: 'Recipient'}
const base = ['--template', 't1', '--integration', 'i1', '--audience', 'users', '--user', 'u1', ...globalArgs]

interface Case {
  name: string
  command: string[]
  /** Where the campaign's own fields sit in the request. */
  fields: (body: Record<string, any>) => Record<string, unknown>
}

const cases: Case[] = [
  {name: 'email', command: ['email', 'campaign', 'create', ...base], fields: (r) => r.campaign},
  {name: 'push', command: ['push', 'campaign', 'create', ...base], fields: (r) => r.campaign},
  {name: 'sms', command: ['sms', 'campaign', 'create', ...base], fields: (r) => r.specifiedUsers ?? r.users},
  {
    name: 'scheduler',
    command: ['scheduler', 'save', '--name', 'Weekly', '--cron', '"0 9 * * 1"', '--yes', ...base],
    fields: (r) => r.task.campaign ?? r.task,
  },
]

let sent: Array<Record<string, any>>
let realFetch: typeof globalThis.fetch

beforeEach(() => {
  sent = []
  realFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const envList = envListAnswer(input, init)
    if (envList) return envList
    if (typeof init?.body === 'string') sent.push(JSON.parse(init.body))
    return new Response('{}', {status: 200, headers: {'Content-Type': 'application/json'}})
  }) as typeof globalThis.fetch
})

afterEach(() => {
  globalThis.fetch = realFetch
})

async function send(testCase: Case, ...extra: string[]): Promise<Record<string, unknown>> {
  const {error} = await runCommand([...testCase.command, ...extra])
  if (error) throw error
  return testCase.fields(sent.at(-1)!)
}

it.each(cases.filter((c) => c.name === 'email' || c.name === 'scheduler'))(
  '$name keeps singleEmailStrategy from --config without --one-each',
  async (testCase) => {
    const fields = await send(testCase, '--config', '{"singleEmailStrategy":true}')
    expect(fields.singleEmailStrategy).toBe(true)
  },
)

describe.each(cases)('$name campaign --config', (testCase) => {
  const config = JSON.stringify({mappedTokens: [binding], campaignTime: 1_900_000_000})

  it('keeps the fields no flag sets', async () => {
    const fields = await send(testCase, '--config', config)
    expect(fields.mappedTokens).toEqual([binding])
    expect(fields.campaignTime).toBe(1_900_000_000)
  })

  it('adds --token to the config bindings; the flag wins on the same key', async () => {
    const fields = await send(testCase, '--config', config, '--token', 'Offer=ten')
    expect(fields.mappedTokens).toEqual([binding, {key: 'Offer', value: 'ten', resolver: 'Custom'}])

    const same = await send(testCase, '--config', config, '--token', 'Recipient.Salutation=friend')
    expect(same.mappedTokens).toEqual([{key: 'Recipient.Salutation', value: 'friend', resolver: 'Custom'}])
  })
})
