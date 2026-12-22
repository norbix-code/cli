import {runCommand as runOclif} from '@oclif/test'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {envListAnswer} from './_env.js'

/**
 * `files max-upload-size`, run the way a user types it, through oclif and the
 * real `@norbix.ai/ts` transport. `fetch` is replaced, so nothing leaves the process.
 */
let calls: Array<{method: string; path: string; body?: Record<string, unknown>}>
let realFetch: typeof globalThis.fetch
/** The project the GET answers with. */
let project: Record<string, unknown>

beforeEach(() => {
  calls = []
  project = {}
  realFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const envList = envListAnswer(input, init)
    if (envList) return envList
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined
    calls.push({method: init?.method ?? 'GET', path: url.pathname, body})
    const answer = url.pathname.startsWith('/v3/account/projects/') ? {item: project} : {}
    return new Response(JSON.stringify(answer), {status: 200, headers: {'Content-Type': 'application/json'}})
  }) as typeof globalThis.fetch
})

afterEach(() => {
  globalThis.fetch = realFetch
})

const globalArgs = ['--project', 'test-project', '--api-key', 'test-api-key', '--region', 'nb-eu-germany']
const LIMIT = '/v3/files/settings/max-upload-size'

/**
 * Run a command and capture what it prints. oclif's `this.log` goes through
 * `console.log`, which vitest intercepts before @oclif/test sees it, so it is
 * captured here; the stderr notes are `process.stderr.write` (captured by @oclif/test).
 */
async function runCommand(argv: string[]): Promise<{error?: Error; stdout: string; stderr: string; result?: unknown}> {
  const lines: string[] = []
  const spy = vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    lines.push(args.map(String).join(' '))
  })
  try {
    const r = await runOclif(argv)
    return {error: r.error, stdout: lines.map((l) => `${l}\n`).join('') + r.stdout, stderr: r.stderr, result: r.result}
  } finally {
    spy.mockRestore()
  }
}

describe('files max-upload-size', () => {
  it('with no flag shows the project value and changes nothing', async () => {
    project = {id: 'test-project', maxUploadSizeMb: 1024}
    const {error, stdout} = await runCommand(['files', 'max-upload-size', ...globalArgs])
    expect(error).toBeUndefined()
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['GET /v3/account/projects/test-project'])
    expect(stdout.trim()).toBe('Biggest file: 1024 MB.')
  })

  it('a project that never changed it answers 500', async () => {
    const {stdout} = await runCommand(['files', 'max-upload-size', '--json', ...globalArgs])
    expect(JSON.parse(stdout)).toEqual({projectId: 'test-project', maxUploadSizeMb: 500})
  })

  it('--mb sends the new limit', async () => {
    const {error, stdout} = await runCommand(['files', 'max-upload-size', '--mb', '1024', ...globalArgs])
    expect(error).toBeUndefined()
    expect(stdout.trim()).toBe('Biggest file changed: 1024 MB.')
    expect(calls).toEqual([{method: 'PATCH', path: LIMIT, body: {maxUploadSizeMb: 1024}}])
  })

  it.each(['0', '5121'])('refuses --mb %s and sends nothing', async (mb) => {
    const {error} = await runCommand(['files', 'max-upload-size', '--mb', mb, ...globalArgs])
    expect(error?.message).toMatch(/Expected an integer (greater|less) than or equal to (1|5120)/)
    expect(calls).toHaveLength(0)
  })

  it('--dry-run sends nothing', async () => {
    const {stdout} = await runCommand(['files', 'max-upload-size', '--mb', '1024', '--dry-run', ...globalArgs])
    expect(stdout).toMatch(/PATCH .*\/files\/settings\/max-upload-size/)
    expect(calls).toHaveLength(0)
  })
})
