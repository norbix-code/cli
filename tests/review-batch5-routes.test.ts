import {runCommand} from '@oclif/test'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'
import {renderCosts, renderEmailPreferences} from '../src/lib/costs.js'
import {envListAnswer} from './_env.js'

/**
 * Review batch 5 (gateway fix/review-batch5): `account costs`, `account me
 * email-preferences [set]` and `push devices --integration` through oclif and
 * the real `@norbix.ai/ts` transport — verb, path, query and body of the one
 * request each sends. `fetch` is replaced, so nothing leaves the process.
 */

interface Call {
  method: string
  path: string
  query: URLSearchParams
  headers: Headers
  body?: Record<string, unknown>
}

let calls: Call[]
let answer: unknown
let realFetch: typeof globalThis.fetch

beforeEach(() => {
  calls = []
  answer = {}
  realFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const envList = envListAnswer(input, init)
    if (envList) return envList
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    calls.push({
      method: init?.method ?? 'GET',
      path: url.pathname,
      query: url.searchParams,
      headers: new Headers(init?.headers),
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined,
    })
    return new Response(JSON.stringify(answer), {status: 200, headers: {'Content-Type': 'application/json'}})
  }) as typeof globalThis.fetch
})

afterEach(() => {
  globalThis.fetch = realFetch
})

const accountArgs = ['--api-key', 'nbsu_k', '--region', 'nb-eu-germany']
const projectArgs = ['--project', 'test-project', '--api-key', 'test-api-key', '--region', 'nb-eu-germany']

describe('account costs', () => {
  it('GET /v3/account/costs/current-month with only an API key and no project header', async () => {
    const {error} = await runCommand(['account', 'costs', ...accountArgs])
    expect(error).toBeUndefined()
    expect(calls).toHaveLength(1)
    expect([calls[0]?.method, calls[0]?.path]).toEqual(['GET', '/v3/account/costs/current-month'])
    expect(calls[0]?.headers.get('norbix-project-id')).toBeNull()
    expect(calls[0]?.headers.get('Authorization')).toBe('Bearer nbsu_k')
  })
})

describe('account me email-preferences', () => {
  it('reads: GET /v3/account/me/email-preferences', async () => {
    const {error} = await runCommand(['account', 'me', 'email-preferences', ...accountArgs])
    expect(error).toBeUndefined()
    expect([calls[0]?.method, calls[0]?.path]).toEqual(['GET', '/v3/account/me/email-preferences'])
  })

  it('set sends only the switches given: PUT with {gettingStartedTips: false}', async () => {
    const {error} = await runCommand(['account', 'me', 'email-preferences', 'set', '--no-getting-started-tips', ...accountArgs])
    expect(error).toBeUndefined()
    expect([calls[0]?.method, calls[0]?.path]).toEqual(['PUT', '/v3/account/me/email-preferences'])
    expect(calls[0]?.body).toEqual({gettingStartedTips: false})
  })

  it('set with both switches', async () => {
    await runCommand(['account', 'me', 'email-preferences', 'set', '--getting-started-tips', '--no-news-and-offers', ...accountArgs])
    expect(calls[0]?.body).toEqual({gettingStartedTips: true, newsAndOffers: false})
  })

  it('set with no switch is refused before any request', async () => {
    const {error} = await runCommand(['account', 'me', 'email-preferences', 'set', ...accountArgs])
    expect(error?.message).toMatch(/--getting-started-tips/)
    expect(calls).toHaveLength(0)
  })

  it('set --dry-run sends nothing', async () => {
    const {error} = await runCommand(['account', 'me', 'email-preferences', 'set', '--news-and-offers', '--dry-run', ...accountArgs])
    expect(error).toBeUndefined()
    expect(calls).toHaveLength(0)
  })
})

describe('push devices --integration', () => {
  it('sends integrationId on the query string', async () => {
    const {error} = await runCommand(['push', 'devices', '--integration', 'int_3vpkyO4MyVs5Yn4yTlEHCr', ...projectArgs])
    expect(error).toBeUndefined()
    expect([calls[0]?.method, calls[0]?.path]).toEqual(['GET', '/v3/notifications/push/devices'])
    expect(calls[0]?.query.get('integrationId')).toBe('int_3vpkyO4MyVs5Yn4yTlEHCr')
  })

  it('without it sends no integrationId', async () => {
    await runCommand(['push', 'devices', ...projectArgs])
    expect(calls[0]?.query.has('integrationId')).toBe(false)
  })
})

describe('the text the commands print', () => {
  it('costs: one cluster with its databases under it; empty sections are left out', () => {
    const text = renderCosts({
      period: '2026-12',
      plan: {bundle: 'Growth', billingPeriod: 'Monthly', isTrial: true, enabledProjects: 2, projectCap: 25, includedRegions: 1, regions: [{code: 'nb-us-virginia', name: 'US — Virginia'}]},
      clusters: [
        {
          displayName: 'Prod',
          region: {code: 'nb-us-virginia', name: 'US — Virginia'},
          tierCode: 'FLEX',
          databaseCount: 2,
          databases: [
            {projectName: 'Benchwise', env: 'PROD', integrationName: 'Database'},
            {projectName: 'Pawbook', env: 'PROD', integrationName: 'Database'},
          ],
        },
      ],
      addOns: [],
      otherRegions: [],
    })
    expect(text.split('\n')).toEqual([
      'Current month costs — 2026-12',
      '',
      'Plan: Growth (Monthly) — trial',
      '  Projects: 2 of 25',
      '  Regions: US — Virginia (the plan includes 1 region)',
      '',
      'Database clusters:',
      '  Prod (FLEX, US — Virginia) — 2 databases',
      '    · Benchwise · PROD (Database)',
      '    · Pawbook · PROD (Database)',
    ])
  })

  it('costs: extra usage in money, add-ons and other regions', () => {
    const text = renderCosts({
      period: '2026-12',
      plan: {bundle: 'Starter', enabledProjects: 3, projectCap: 5},
      extraUsage: {totalCents: 2450, lines: [{name: 'Main', cents: 900}]},
      addOns: [{name: 'Extra regions', quantity: 1}],
      otherRegions: [{region: {code: 'nb-eu-germany', name: 'EU — Germany (Frankfurt)'}, projectCount: 1, clusters: []}],
    })
    expect(text).toContain('Extra usage: $24.50\n  Main: $9.00')
    expect(text).toContain('Add-ons:\n  Extra regions: 1')
    expect(text).toContain('Other regions:\n  EU — Germany (Frankfurt) — 1 project')
  })

  it('email preferences: the two switches and the always-sent list', () => {
    expect(renderEmailPreferences({gettingStartedTips: false, newsAndOffers: true, alwaysSent: ['Team invitations']})).toBe(
      'Getting started tips: off\nNews and offers: on\nAlways sent:\n  · Team invitations',
    )
  })
})
