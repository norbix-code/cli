import {CliError} from './cli-error.js'
import {EXIT} from './exit-codes.js'

/**
 * Close and reopen of a support case by its customer (sup_6GHjxyB8CJhP3tMhqDMrI8). The gateway's rules
 * (SupportCase.Transitions): close only from Resolved; reopen from Resolved, or from Closed within 30
 * days of closing, with a reason. The CLI reads the case first and answers in plain words before
 * anything is sent; the gateway's own refusals (the status changed meanwhile) get the same words.
 *
 * No oclif import.
 */

/** A case status in the words a customer reads. */
export function statusWords(status: string | number | undefined): string {
  const name = typeof status === 'number' ? (['Open', 'Triaged', 'InProgress', 'WaitingOnCustomer', 'Resolved', 'Closed'][status] ?? String(status)) : (status ?? 'unknown')
  switch (name) {
    case 'Open':
    case 'Triaged': {
      return 'open (not answered yet)'
    }

    case 'InProgress': {
      return 'in progress'
    }

    case 'WaitingOnCustomer': {
      return 'waiting on you'
    }

    case 'Resolved': {
      return 'resolved'
    }

    case 'Closed': {
      return 'closed'
    }

    default: {
      return name
    }
  }
}

/** The status name of a `getSupportCase` answer ({result: {case: {status}}}). */
export function caseStatus(answer: unknown): string | undefined {
  const s = (answer as {result?: {case?: {status?: unknown}}} | undefined)?.result?.case?.status
  if (typeof s === 'number') return ['Open', 'Triaged', 'InProgress', 'WaitingOnCustomer', 'Resolved', 'Closed'][s]
  return typeof s === 'string' ? s : undefined
}

const refused = (code: string, message: string, hint: string) =>
  new CliError({exit: EXIT.VALIDATION, code, message, hint, docs: 'norbix support --help'})

/** Why `support close` cannot go on, or undefined when the case is resolved. */
export function closeRefusal(caseId: string, status: string | undefined): CliError | undefined {
  if (status === undefined || status === 'Resolved') return undefined
  if (status === 'Closed') {
    return refused('CM-ERRORS-SUPPORT-003', `Case ${caseId} is closed already.`, `If the problem is back, reopen it: norbix support reopen ${caseId} --message "<what happens>"`)
  }

  return refused(
    'CM-ERRORS-SUPPORT-002',
    `Case ${caseId} is ${statusWords(status)}, not resolved: only a resolved case can be closed.`,
    `Norbix support marks it resolved when the fix is in. To answer or add details now: norbix support reply ${caseId} --message "<text>"`,
  )
}

/** Why `support reopen` cannot go on, or undefined when the case is resolved or closed. */
export function reopenRefusal(caseId: string, status: string | undefined): CliError | undefined {
  if (status === undefined || status === 'Resolved' || status === 'Closed') return undefined
  return refused(
    'CM-ERRORS-SUPPORT-002',
    `Case ${caseId} is still open (${statusWords(status)}): there is nothing to reopen.`,
    `Add your message to it instead: norbix support reply ${caseId} --message "<text>"`,
  )
}

/** The gateway refused the step: the same plain words for its codes; any other error as it came. */
export function explainTransitionError(error: unknown, caseId: string, step: 'close' | 'reopen'): unknown {
  const code = (error as {code?: string; errorCode?: string} | undefined)?.code ?? (error as {errorCode?: string} | undefined)?.errorCode
  switch (code) {
    case 'CM-ERRORS-SUPPORT-002': {
      return step === 'close'
        ? refused(code, `Only a resolved case can be closed, and case ${caseId} is not resolved (any more).`, `See where it stands: norbix support show ${caseId}. To add details: norbix support reply ${caseId} --message "<text>"`)
        : refused(code, `Only a resolved or closed case can be reopened, and case ${caseId} is still open.`, `Add your message to it instead: norbix support reply ${caseId} --message "<text>"`)
    }

    case 'CM-ERRORS-SUPPORT-003': {
      return refused(code, `Case ${caseId} is closed already.`, `If the problem is back: norbix support reopen ${caseId} --message "<what happens>"`)
    }

    case 'CM-ERRORS-SUPPORT-008': {
      return refused(code, `Case ${caseId} was closed more than 30 days ago and can no longer be reopened.`, 'Open a new case and name this one in it: norbix support report --help')
    }

    default: {
      return error
    }
  }
}
