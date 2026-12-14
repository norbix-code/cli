import {Flags} from '@oclif/core'

import {usageError} from './cli-error.js'
import {parseKeyValues} from './marketplace.js'
import {readJsonObject} from './push.js'
import {executionIdentityFlag} from './triggers.js'

/** Field names of a 5-field cron, for help texts and the error message. */
export const CRON_FIELDS = 'minute hour day-of-month month day-of-week'

/**
 * The flags every task save shares — `scheduler save` (email campaign),
 * `scheduler save code` and `scheduler save workflow`: what the task is
 * called, when it fires and who it runs as.
 */
export const taskFlags = {
  id: Flags.string({description: 'Task ID — set it to update that task instead of creating one'}),
  name: Flags.string({required: true, description: 'Task name'}),
  description: Flags.string({description: 'What the task is for'}),
  cron: Flags.string({required: true, description: `When it runs: a 5-field cron (${CRON_FIELDS}) in UTC`}),
  'execution-identity': executionIdentityFlag,
  initiator: Flags.string({description: "User ID (usr_…) the task is attributed to; default: you when you are a project user, otherwise the task's run-as identity"}),
  enabled: Flags.boolean({
    description: 'Start firing on the cron right away (--no-enabled saves it switched off)',
    allowNo: true,
    default: true,
  }),
  'stop-on-error': Flags.boolean({description: 'Switch the task off after a run fails', default: false}),
}

export interface TaskFlags {
  id?: string
  name: string
  description?: string
  cron: string
  'execution-identity'?: string
  initiator?: string
  enabled: boolean
  'stop-on-error': boolean
}

/** A 5-field cron, normalised to single spaces; anything else is refused with an example. */
export function parseCron(cron: string, fail: (message: string) => never): string {
  const fields = cron.trim().split(/\s+/)
  if (fields.length !== 5) {
    fail(`--cron needs 5 fields (${CRON_FIELDS}), got ${fields.length}: "${cron}". Example: --cron "0 9 * * 1" (Mondays 09:00 UTC).`)
  }

  return fields.join(' ')
}

/** The save request around a task body: the same envelope for every task type. */
export function taskRequest(flags: TaskFlags, cron: string, task: Record<string, unknown>): Record<string, unknown> {
  return {
    taskId: flags.id,
    name: flags.name,
    description: flags.description,
    cron,
    executionIdentityId: flags['execution-identity'],
    initiatorUserId: flags.initiator,
    isEnabled: flags.enabled,
    stopOnError: flags['stop-on-error'],
    task,
  }
}

/** What --payload of a Workflow call task takes (both `scheduler save --workflow` and `scheduler save workflow`). */
export const WORKFLOW_PAYLOAD_HELP =
  "A value for the run's @Model.Request.*: key=value, a JSON object ('{\"period\":\"week\"}'), @file.json or - for stdin (repeat; later values win). Values are kept as text: numbers and true / false are sent as text, a nested object or list is refused"

/** The --workflow / --payload flags of a Workflow call task. */
export const workflowTaskFlags = {
  workflow: Flags.string({description: 'Workflow ID (wf_…) to start; `norbix code workflows list`'}),
  payload: Flags.string({description: WORKFLOW_PAYLOAD_HELP, multiple: true}),
}

/**
 * Repeated --payload values → the task's string payload. Each value is
 * key=value, a JSON object (inline, @file.json or -); the gateway keeps a
 * string → string map (WorkflowSchedulerTaskRequest.Payload), so numbers and
 * booleans are sent as their text and a nested object or list is refused.
 */
export async function parseTaskPayload(values: string[] | undefined, flagName = 'payload'): Promise<Record<string, string> | undefined> {
  if (!values?.length) return undefined
  const bag: Record<string, string> = {}
  for (const value of values) {
    const text = value.trim()
    if (!(text.startsWith('{') || text.startsWith('@') || text === '-')) {
      Object.assign(bag, parseKeyValues([value], flagName))
      continue
    }

    let object: Record<string, unknown>
    try {
      object = await readJsonObject(text, flagName)
    } catch (error) {
      throw usageError(
        `--${flagName} ${text.startsWith('{') ? 'is not' : 'does not hold'} a JSON object: ${(error as Error).message}`,
        `e.g. --${flagName} '{"period":"week"}', --${flagName} @payload.json or --${flagName} period=week`,
      )
    }

    for (const [key, v] of Object.entries(object)) {
      if (v === null || v === undefined) continue
      if (typeof v === 'object') {
        throw usageError(
          `--${flagName} "${key}" is ${Array.isArray(v) ? 'a list' : 'an object'}: a Workflow call task keeps text values only.`,
          `Send it as text (a JSON string) and parse it in the workflow, or split it into several keys.`,
        )
      }

      bag[key] = String(v)
    }
  }

  return bag
}

/** The task body of a Workflow call task. */
export function workflowTask(workflow: string, payload: Record<string, string> | undefined): Record<string, unknown> {
  return {type: 'WorkflowCall', workflowRef: workflow, ...(payload ? {payload} : {})}
}

/** One row of a task's run history, as the gateway sends it. */
export interface TaskRun {
  logId?: string
  atUtc?: string
  outcome?: string
  reason?: string
  detail?: string
  correlationId?: string
  executionIdentityName?: string
  executionIdentityIsDefault?: boolean
  /** A "Webhook call" task's run: what the receiver answered on the latest try. */
  answer?: TaskRunAnswer
}

/** The receiver's answer to a scheduled web address call (gateway SchedulerTaskRunAnswerDto). */
export interface TaskRunAnswer {
  destinationId?: string
  statusCode?: number
  body?: string
  detail?: string
  try?: number
  delivered?: boolean
  final?: boolean
  nextTryAtUnix?: number
}

/** One line for an answer: "202 delivered", "503 try 1 of 5, next 02:02:37Z", "404 refused", "not called". */
export function answerText(answer: TaskRunAnswer | undefined): string {
  if (!answer) return ''
  const status = typeof answer.statusCode === 'number' ? String(answer.statusCode) : 'no answer'
  if (answer.delivered) return `${status} delivered`
  if (answer.try === 0) return 'not called'
  if (!answer.final) {
    const next = typeof answer.nextTryAtUnix === 'number' ? `, next ${new Date(answer.nextTryAtUnix * 1000).toISOString().slice(11, 19)}Z` : ''
    return `${status} try ${answer.try ?? 1} of 5${next}`
  }
  if (typeof answer.statusCode === 'number' && answer.statusCode >= 400 && answer.statusCode < 500) return `${status} refused`
  return `${status} not delivered after ${answer.try ?? 5} tries`
}

/**
 * The run history as a table: when, outcome, reason, who it ran as, the detail of a failed run — and,
 * for a "Webhook call" task, the receiver's ANSWER (the column shows only when a run has one).
 */
export function formatTaskRuns(runs: TaskRun[] | undefined): string {
  if (!runs?.length) return 'No runs yet.'
  const withAnswer = runs.some((r) => r.answer)
  const rows = runs.map((r) => [
    r.atUtc ?? '',
    r.outcome ?? '',
    r.reason ?? '',
    r.executionIdentityName ? `${r.executionIdentityName}${r.executionIdentityIsDefault ? ' (default)' : ''}` : '',
    ...(withAnswer ? [answerText(r.answer)] : []),
    r.detail ?? '',
  ])
  const header = ['WHEN (UTC)', 'OUTCOME', 'REASON', 'RAN AS', ...(withAnswer ? ['ANSWER'] : []), 'DETAIL']
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((row) => row[i]!.length)))
  const line = (cells: string[]) =>
    cells
      .map((c, i) => (i === cells.length - 1 ? c : c.padEnd(widths[i]!)))
      .join('  ')
      .trimEnd()
  return [line(header), ...rows.map(line)].join('\n')
}
