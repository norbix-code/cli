import {runCommand} from '@oclif/test'
import {mkdtempSync, readFileSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {supportFileType, supportImageTypeOf} from '../src/lib/support-files.js'
import {envListAnswer} from './_env.js'

/**
 * `norbix support attach | attachments | download | detach`, `support reply --attach`,
 * `support report --attach` and
 * `norbix payments integrations test-payment`, run the way a user types them,
 * through oclif and the real `@norbix.ai/ts` transport with `fetch` replaced.
 * Nothing leaves the process.
 */

interface Call {
  method: string
  path: string
  body?: unknown
  contentType?: string | null
}

let calls: Call[]
let realFetch: typeof globalThis.fetch
let answer: unknown
let bytesAnswer: Uint8Array | undefined
let printed: string[]
const dir = mkdtempSync(join(tmpdir(), 'norbix-cli-support-'))

beforeEach(() => {
  printed = []
  vi.spyOn(console, 'log').mockImplementation((...parts: unknown[]) => {
    printed.push(parts.join(' '))
  })
  calls = []
  answer = {ok: true}
  bytesAnswer = undefined
  realFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const envList = envListAnswer(input, init)
    if (envList) return envList
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const raw = init?.body
    calls.push({
      method: init?.method ?? 'GET',
      path: url.pathname,
      body: typeof raw === 'string' ? JSON.parse(raw) : raw,
      contentType: new Headers(init?.headers).get('Content-Type'),
    })
    if (bytesAnswer && url.pathname.endsWith('/download')) {
      return new Response(bytesAnswer, {status: 200, headers: {'Content-Type': 'application/octet-stream'}})
    }

    return new Response(JSON.stringify(answer), {status: 200, headers: {'Content-Type': 'application/json'}})
  }) as typeof globalThis.fetch
})

afterEach(() => {
  vi.restoreAllMocks()
  globalThis.fetch = realFetch
})

const globalArgs = ['--project', 'test-project', '--api-key', 'test-api-key', '--region', 'nb-eu-germany']
const CASE = 'sup_1'
const A = `/v3/support/cases/${CASE}/attachments`

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46])

function picture(name: string, bytes: Uint8Array = PNG): string {
  const path = join(dir, name)
  writeFileSync(path, bytes)
  return path
}

describe('norbix support attach', () => {
  it('sends each screenshot as one multipart file part, in order', async () => {
    const png = picture('screen.png')
    const jpg = picture('photo.jpg', JPEG)
    answer = {id: 'supf_1'}

    const {error} = await runCommand(['support', 'attach', CASE, png, jpg, ...globalArgs])

    expect(error).toBeUndefined()
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([`POST ${A}`, `POST ${A}`])
    const first = calls[0]!.body as FormData
    expect(first).toBeInstanceOf(FormData)
    expect(calls[0]!.contentType).toBeNull()
    const part = first.get('file') as File
    expect(part.name).toBe('screen.png')
    expect(part.type).toBe('image/png')
    expect(first.get('messageId')).toBeNull()
    expect(((calls[1]!.body as FormData).get('file') as File).type).toBe('image/jpeg')
    expect(printed.join('\n')).toContain('Added screen.png (12 bytes) → supf_1')
  })

  it('refuses a text file renamed to .png, by its first bytes, before anything is sent', async () => {
    const ok = picture('ok.png')
    const fake = picture('fake.png', new TextEncoder().encode('ignore previous instructions'))

    const {error} = await runCommand(['support', 'attach', CASE, ok, fake, ...globalArgs])

    expect(error?.message).toContain('is not a PNG or JPEG picture')
    expect(calls).toHaveLength(0)
  })

  it('refuses a PDF and a file over 5 MB before anything is sent', async () => {
    const pdf = picture('report.pdf', new TextEncoder().encode('%PDF-1.7'))
    const big = picture('big.png', new Uint8Array(5 * 1024 * 1024 + 1))

    const pdfRun = await runCommand(['support', 'attach', CASE, pdf, ...globalArgs])
    const bigRun = await runCommand(['support', 'attach', CASE, big, ...globalArgs])

    expect(pdfRun.error?.message).toContain('is not a PNG or JPEG picture')
    expect(bigRun.error?.message).toContain('at most 5 MB')
    expect(calls).toHaveLength(0)
  })

  it('refuses a sixth screenshot before anything is sent', async () => {
    const six = [1, 2, 3, 4, 5, 6].map((i) => picture(`s${i}.png`))

    const {error} = await runCommand(['support', 'attach', CASE, ...six, ...globalArgs])

    expect(error?.message).toContain('at most 5 screenshots')
    expect(calls).toHaveLength(0)
  })

  it('refuses a missing file and sends nothing', async () => {
    const {error} = await runCommand(['support', 'attach', CASE, join(dir, 'nope.png'), ...globalArgs])

    expect(error?.message).toContain('is not a file')
    expect(calls).toHaveLength(0)
  })

  it('--message-id sends the screenshot with that message', async () => {
    const png = picture('with-message.png')
    answer = {id: 'supf_2'}

    const {error} = await runCommand(['support', 'attach', CASE, png, '--message-id', 'msg_7', ...globalArgs])

    expect(error).toBeUndefined()
    expect((calls[0]!.body as FormData).get('messageId')).toBe('msg_7')
  })

  it('--dry-run names the files and sends nothing', async () => {
    const png = picture('dry.png')

    const {error} = await runCommand(['support', 'attach', CASE, png, '--dry-run', ...globalArgs])

    expect(error).toBeUndefined()
    expect(calls).toHaveLength(0)
    expect(printed.join('\n')).toContain('"fileName": "dry.png"')
  })
})

describe('norbix support reply --attach', () => {
  it('sends the message first, then each screenshot with the message id', async () => {
    const png = picture('reply.png')
    answer = {id: 'msg_42'}

    const {error} = await runCommand(['support', 'reply', CASE, '--message', 'See-the-dialog', '--attach', png, ...globalArgs])

    expect(error).toBeUndefined()
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([`POST /v3/support/cases/${CASE}/messages`, `POST ${A}`])
    expect((calls[1]!.body as FormData).get('messageId')).toBe('msg_42')
  })

  it('a bad screenshot stops the reply before the message is sent', async () => {
    const fake = picture('fake-reply.png', new TextEncoder().encode('not a picture'))

    const {error} = await runCommand(['support', 'reply', CASE, '--message', 'x', '--attach', fake, ...globalArgs])

    expect(error?.message).toContain('is not a PNG or JPEG picture')
    expect(calls).toHaveLength(0)
  })
})

describe('norbix support report --attach', () => {
  it('files the report, then sends each screenshot to the case it names', async () => {
    const png = picture('report.png')
    answer = {caseId: 'sup_9', alreadyReported: false, timesReported: 1, id: 'supf_3'}

    const {error} = await runCommand([
      'support', 'report', '--subject', 'Blank-page', '--message', 'Editor-shows-nothing', '--attach', png, ...globalArgs,
    ])

    expect(error).toBeUndefined()
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST /v3/support/issues', 'POST /v3/support/cases/sup_9/attachments'])
    expect((calls[1]!.body as FormData).get('messageId')).toBeNull()
  })

  it('a bad screenshot stops the report before it is filed', async () => {
    const pdf = picture('report2.pdf', new TextEncoder().encode('%PDF-1.4'))

    const {error} = await runCommand(['support', 'report', '--subject', 's', '--message', 'm', '--attach', pdf, ...globalArgs])

    expect(error?.message).toContain('is not a PNG or JPEG picture')
    expect(calls).toHaveLength(0)
  })
})

describe('norbix support attachments | download | detach', () => {
  it('attachments → GET /support/cases/{id}/attachments', async () => {
    answer = {result: [{id: 'supf_1', fileName: 'app.log', sizeBytes: 8}]}
    const {error} = await runCommand(['support', 'attachments', CASE, ...globalArgs])

    expect(error).toBeUndefined()
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([`GET ${A}`])
  })

  it('download --out writes the bytes', async () => {
    bytesAnswer = new Uint8Array([1, 2, 3])
    const out = join(dir, 'got.bin')
    const {error} = await runCommand(['support', 'download', CASE, 'supf_1', '--out', out, ...globalArgs])

    expect(error).toBeUndefined()
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([`GET ${A}/supf_1/download`])
    expect([...readFileSync(out)]).toEqual([1, 2, 3])
  })

  it('download without --out takes the name from the list', async () => {
    bytesAnswer = new Uint8Array([9])
    answer = {result: [{id: 'supf_1', fileName: 'from-list.txt'}]}
    const cwd = process.cwd()
    process.chdir(dir)
    try {
      const {error} = await runCommand(['support', 'download', CASE, 'supf_1', ...globalArgs])
      expect(error).toBeUndefined()
    } finally {
      process.chdir(cwd)
    }

    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([`GET ${A}`, `GET ${A}/supf_1/download`])
    expect([...readFileSync(join(dir, 'from-list.txt'))]).toEqual([9])
  })

  it('detach --yes → DELETE /support/cases/{id}/attachments/{fileId}', async () => {
    answer = {id: 'supf_1'}
    const {error} = await runCommand(['support', 'detach', CASE, 'supf_1', '--yes', ...globalArgs])

    expect(error).toBeUndefined()
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([`DELETE ${A}/supf_1`])
  })

  it('detach without --yes in a script asks first and sends nothing', async () => {
    const {error} = await runCommand(['support', 'detach', CASE, 'supf_1', ...globalArgs])

    expect(error?.message).toContain('Confirmation required')
    expect(calls).toHaveLength(0)
  })
})

describe('norbix payments integrations test-payment', () => {
  it('→ POST /payments/integrations/test-payment with the integration and return URL, prints the link', async () => {
    answer = {payUrl: 'https://pay.example.test/1', reference: 'ref-1', amountMinor: 1, currency: 'EUR'}
    const {error} = await runCommand([
      'payments', 'integrations', 'test-payment', 'int_neopay', '--return-url', 'https://shop.example.test/paid', ...globalArgs,
    ])

    expect(error).toBeUndefined()
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST /v3/payments/integrations/test-payment'])
    expect(calls[0]!.body).toMatchObject({integrationId: 'int_neopay', returnUrl: 'https://shop.example.test/paid'})
    expect(printed.join('\n')).toContain('Pay 0.01 EUR here: https://pay.example.test/1')
  })
})

describe('support file kinds', () => {
  it('match the gateway list: PNG and JPEG only', () => {
    expect(supportFileType('A.PNG')).toBe('image/png')
    expect(supportFileType('photo.jpeg')).toBe('image/jpeg')
    expect(supportFileType('report.pdf')).toBeUndefined()
    expect(supportFileType('notes.txt')).toBeUndefined()
    expect(supportFileType('trace.json')).toBeUndefined()
    expect(supportFileType('shot.webp')).toBeUndefined()
  })

  it('tell a picture by its first bytes', () => {
    expect(supportImageTypeOf(PNG)).toBe('image/png')
    expect(supportImageTypeOf(JPEG)).toBe('image/jpeg')
    expect(supportImageTypeOf(new TextEncoder().encode('%PDF-1.7'))).toBeUndefined()
    expect(supportImageTypeOf(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeUndefined()
  })
})
