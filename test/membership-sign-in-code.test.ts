import {runCommand} from '@oclif/test'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'
import {envListAnswer} from '../tests/_env.js'
import {signInCodeSave} from '../src/commands/membership/settings/sign-in-code/set.js'

/**
 * The sign-in code of a project's own users (gateway
 * docs/tasks/enduser-signin-email-code.md): the settings command sends the
 * single-setting save RequireSignInEmailCode, and the gateway's refusal
 * (no default e-mail provider) reaches the terminal as it comes.
 */

const globalArgs = ['--project', 'test-project', '--api-key', 'test-api-key', '--region', 'nb-eu-germany']
const REFUSAL =
  'No default e-mail provider in: PROD. Connect one there first (Email → Integrations; the built-in test provider is enough to try it).'

let puts: unknown[]
let realFetch: typeof globalThis.fetch

function fakeFetch(answer: {status: number; body: unknown}): void {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const envList = envListAnswer(input, init, ['PROD', 'TEST'])
    if (envList) return envList
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (init?.method === 'PUT' && url.includes('/membership/authorization')) puts.push(JSON.parse(String(init.body)))
    return new Response(JSON.stringify(answer.body), {status: answer.status, headers: {'Content-Type': 'application/json'}})
  }) as typeof globalThis.fetch
}

const ok = {status: 200, body: {responseStatus: {isSuccess: true, errors: []}}}

beforeEach(() => {
  puts = []
  realFetch = globalThis.fetch
})

afterEach(() => {
  globalThis.fetch = realFetch
})

describe('norbix membership settings sign-in-code set', () => {
  it('--on saves RequireSignInEmailCode = true', async () => {
    fakeFetch(ok)

    const {error} = await runCommand(['membership', 'settings', 'sign-in-code', 'set', '--on', '--env', 'PROD', ...globalArgs])

    expect(error).toBeUndefined()
    expect(puts).toEqual([expect.objectContaining({setting: 'RequireSignInEmailCode', requireSignInEmailCode: true})])
  })

  it('--off saves RequireSignInEmailCode = false', async () => {
    fakeFetch(ok)

    const {error} = await runCommand(['membership', 'settings', 'sign-in-code', 'set', '--off', '--env', 'PROD', ...globalArgs])

    expect(error).toBeUndefined()
    expect(puts).toEqual([expect.objectContaining({setting: 'RequireSignInEmailCode', requireSignInEmailCode: false})])
  })

  it('shows the gateway refusal as it comes', async () => {
    fakeFetch({
      status: 400,
      body: {
        responseStatus: {
          isSuccess: false,
          errors: [{message: REFUSAL, errorCode: 'CM-ERRORS-MEMBERSHIP-USERS-060', context: {Setting: 'RequireSignInEmailCode'}}],
        },
      },
    })

    const {error} = await runCommand(['membership', 'settings', 'sign-in-code', 'set', '--on', '--env', 'PROD', ...globalArgs])

    expect(error?.message).toContain(REFUSAL)
  })

  it('maps the flags to the save, and nothing to nothing', () => {
    expect(signInCodeSave({on: true})).toEqual({setting: 'RequireSignInEmailCode', requireSignInEmailCode: true})
    expect(signInCodeSave({off: true})).toEqual({setting: 'RequireSignInEmailCode', requireSignInEmailCode: false})
    expect(signInCodeSave({})).toBeUndefined()
  })

  it('refuses a call with neither --on nor --off', async () => {
    fakeFetch(ok)
    const {error} = await runCommand(['membership', 'settings', 'sign-in-code', 'set', '--env', 'PROD', ...globalArgs])
    expect(error?.message).toContain('Pass --on or --off.')
    expect(puts).toHaveLength(0)
  })
})
