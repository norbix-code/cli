import {NorbixError, type Norbix} from '@norbix.ai/ts'

import {normaliseResult, type IntegrationTestResultItem, type ResponseStatusError} from './filesIntegrationTest.js'

/**
 * `POST /{version}/notifications/email/integrations/test` — the test of an
 * email integration. The gateway sends the test message as a real campaign to
 * one address, waits up to 12 seconds for it and answers one step
 * (`SendEmail`) with the outcome, plus the id of that campaign.
 */

/** The step result while the message is still on its way after the gateway's wait. */
export const STILL_SENDING = 'PROCESSING'

export interface TestEmailIntegrationResult {
  items?: IntegrationTestResultItem[]
  /** The campaign the test message was sent as. Missing when the test stopped before one was made. */
  campaignId?: string
  responseStatus?: {
    isSuccess?: boolean
    errors?: ResponseStatusError[]
    message?: string
    errorCode?: string
  }
}

/** What `--json` returns, and what the command returns to a caller. */
export interface EmailIntegrationTestOutput {
  integrationId: string
  to: string
  /** True only when the gateway said so AND every step is OK. */
  ok: boolean
  /** `passed`, `failed`, or `processing` (the message is still being sent: not a pass, not a failure yet). */
  status: 'passed' | 'failed' | 'processing'
  campaignId?: string
  steps: Array<{operation: string; result: string; detail?: string; errors: string[]}>
  errors: string[]
  /** The commands that read the campaign of the test; only when there is a campaign. */
  next?: string[]
}

export async function callTestEmailIntegration(
  client: Norbix,
  integrationId: string,
  to: string,
): Promise<TestEmailIntegrationResult> {
  try {
    const res = await client.hub.notifications.testEmailIntegration({integrationId, to})
    return (res ?? {}) as TestEmailIntegrationResult
  } catch (error) {
    // The SDK throws on a 2xx with `responseStatus.isSuccess = false`. Here
    // that answer is a result, not a failure of the call: the command prints
    // the gateway's errors (and any step) itself.
    if (error instanceof NorbixError && error.status >= 200 && error.status < 300 && isObject(error.raw)) {
      return error.raw as TestEmailIntegrationResult
    }

    throw error
  }
}

export function summariseEmailTest(integrationId: string, to: string, res: TestEmailIntegrationResult): EmailIntegrationTestOutput {
  const steps = (res.items ?? []).map((item) => ({
    operation: item.operation,
    result: normaliseResult(item.result),
    ...(item.detail ? {detail: item.detail} : {}),
    errors: item.errors ?? [],
  }))
  const errors = (res.responseStatus?.errors ?? [])
    .map((e) => e.message ?? e.errorCode ?? '')
    .filter(Boolean)
  const gatewayOk = res.responseStatus?.isSuccess !== false
  if (!gatewayOk && errors.length === 0) {
    errors.push('the gateway answered isSuccess: false without an error message')
  }

  const ok = gatewayOk && steps.length > 0 && steps.every((s) => s.result === 'OK')
  const processing = !ok && gatewayOk && steps.length > 0 && steps.every((s) => s.result === 'OK' || s.result === STILL_SENDING)
  const campaignId = res.campaignId || undefined
  return {
    integrationId,
    to,
    ok,
    status: ok ? 'passed' : processing ? 'processing' : 'failed',
    ...(campaignId ? {campaignId, next: readCommands(campaignId)} : {}),
    steps,
    errors,
  }
}

/** The CLI commands that show what happened to the test message. */
export function readCommands(campaignId: string): string[] {
  return [`norbix email notifications ${campaignId}`, `norbix email campaign ${campaignId}`]
}

/** The lines printed for a person, before the verdict. */
export function renderEmailTest(output: EmailIntegrationTestOutput): string[] {
  const width = Math.max(0, ...output.steps.map((s) => s.operation.length))
  const pad = ' '.repeat(width + 2)
  const lines: string[] = []
  for (const step of output.steps) {
    const label = step.result === STILL_SENDING ? `${step.result} (still being sent)` : step.result
    lines.push(`${step.operation.padEnd(width)}  ${label}`)
    if (step.detail) lines.push(`${pad}${step.detail}`)
    for (const error of step.errors) lines.push(`${pad}- ${error}`)
  }

  if (output.campaignId) {
    lines.push('', `Campaign: ${output.campaignId}`, `Read its messages: ${output.next![0]}`, `The campaign itself: ${output.next![1]}`)
  }

  return lines
}

export function emailTestFailureMessage(output: EmailIntegrationTestOutput): string {
  if (output.errors.length > 0) {
    return `The email integration test was refused: ${output.errors.join('; ')}`
  }

  if (output.steps.length === 0) {
    return 'The gateway returned no test steps, so nothing was proven.'
  }

  const named = output.steps
    .filter((s) => s.result !== 'OK')
    .map((s) => `${s.operation} ${s.result}`)
    .join(', ')
  return `The email integration test failed: ${named}.`
}

export function emailTestProcessingMessage(output: EmailIntegrationTestOutput): string {
  const read = output.campaignId ? ` Look again in a minute: ${output.next![0]}` : ''
  return `The test message is still being sent, so the test has not passed yet.${read}`
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
