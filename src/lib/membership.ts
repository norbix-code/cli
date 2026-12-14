import {Flags} from '@oclif/core'

import {CliError, usageError} from './cli-error.js'
import {EXIT} from './exit-codes.js'

/**
 * Shared bits of the membership commands (`users …`, `users contacts …`,
 * `membership settings …`): list flags, true/false flags and the profile
 * fields a login and a contact share.
 */

/** `--x a --x b,c` → `['a', 'b', 'c']`; no flag → undefined. */
export function listOf(values: string[] | undefined): string[] | undefined {
  const items = (values ?? []).flatMap((v) => v.split(',')).map((r) => r.trim()).filter((r) => r.length > 0)
  return items.length > 0 ? items : undefined
}

/** `'true'` / `'false'` from a `--flag true|false` option; undefined when not given. */
export function boolOf(value: string | undefined): boolean | undefined {
  return value === undefined ? undefined : value === 'true'
}

/** A `--flag true|false` option: unset means "keep what is there". */
export function boolFlag(description: string) {
  return Flags.string({description, options: ['true', 'false']})
}

/** The profile flags a login (`users register`, `users update`) and a contact (`users contacts create/update`) share. */
export const profileFlags = {
  name: Flags.string({description: 'Display name'}),
  'first-name': Flags.string({description: 'First name'}),
  'last-name': Flags.string({description: 'Last name'}),
  language: Flags.string({description: 'Language code, e.g. en or lt'}),
  'time-zone': Flags.string({description: 'Time zone, e.g. Europe/Vilnius'}),
  company: Flags.string({description: 'Company'}),
  country: Flags.string({description: 'Country'}),
  city: Flags.string({description: 'City'}),
  notes: Flags.string({description: 'Notes about the person'}),
}

export type ProfileFlagValues = {
  name?: string
  'first-name'?: string
  'last-name'?: string
  language?: string
  'time-zone'?: string
  company?: string
  country?: string
  city?: string
  notes?: string
}

/** The profile fields that were passed, under the gateway's names; empty object when none. */
export function profileOf(flags: ProfileFlagValues): Record<string, string> {
  const pairs: Array<[string, string | undefined]> = [
    ['displayName', flags.name],
    ['firstName', flags['first-name']],
    ['lastName', flags['last-name']],
    ['language', flags.language],
    ['timeZone', flags['time-zone']],
    ['company', flags.company],
    ['country', flags.country],
    ['city', flags.city],
    ['notes', flags.notes],
  ]
  return Object.fromEntries(pairs.filter((p): p is [string, string] => p[1] !== undefined))
}

/**
 * A read-then-save got nothing back: saving now would replace the stored
 * value with an empty one, so nothing is saved (exit 5).
 */
export function nothingRead(what: string, hint: string): CliError {
  return new CliError({
    exit: EXIT.NOT_FOUND,
    code: 'NOT_FOUND',
    message: `Could not read the current ${what}; nothing was saved.`,
    hint,
  })
}

/** Help line of every read-then-save command: what --dry-run shows. */
export const READ_FIRST_DRY_RUN = `--dry-run sends nothing, not even the read, so its request shows only the
fields you pass.`

/** The placeholders a policy resource may name its account / project with (the Norbix templates write `{account}:{project}:…`). */
const ACCOUNT_PLACEHOLDERS = new Set(['{account}', '{accountId}', '{account_id}', '<account>', '<accountId>', '<account_id>'])
const PROJECT_PLACEHOLDERS = new Set(['{project}', '{projectId}', '{project_id}', '<project>', '<projectId>', '<project_id>'])

/** Help text: what a policy resource looks like (sup_SJh87mbyHvMAx5qxsY9iL). */
export const POLICY_RESOURCE_HELP = `A resource has 5 parts, account:project:module:kind:id, e.g.
*:*:database:collection:orders. Each part is a real id or * (any). * in the
account and project parts never reaches beyond the account and project the
policy belongs to, so *:*:… is the usual start. {account} and {project}
(as the Norbix templates write them) are filled in by the CLI with the
account and project it works for (--account / --project, the profile or the
sign-in); any other placeholder is refused by Norbix.`

/**
 * Fill `{account}` / `{project}` (and the `<account>` / `<project>` spellings)
 * in the first two parts of every `permissions[].resources` entry with the
 * account and project the command works for. The Hub refuses a placeholder
 * (CM-ERRORS-MEMBERSHIP-019); nothing else in the document is touched. A
 * document that is not a policy JSON object is returned as it is (the Hub
 * answers for it).
 */
export function fillPolicyPlaceholders(documentJson: string, ids: {accountId?: string; projectId?: string}): string {
  let doc: unknown
  try {
    doc = JSON.parse(documentJson)
  } catch {
    return documentJson
  }

  const permissions = (doc as {permissions?: unknown} | null)?.permissions
  if (!Array.isArray(permissions)) return documentJson
  let changed = false
  for (const permission of permissions) {
    const resources = (permission as {resources?: unknown} | null)?.resources
    if (!Array.isArray(resources)) continue
    for (const [i, resource] of resources.entries()) {
      if (typeof resource !== 'string') continue
      const parts = resource.split(':')
      if (parts.length < 2) continue
      const fill = (at: 0 | 1, names: Set<string>, value: string | undefined, what: string, prefix: string, hint: string) => {
        if (!names.has(parts[at]!)) return
        if (!value) {
          throw usageError(`The policy resource "${resource}" names ${parts[at]}, and the ${what} is not known here.`, hint, 'norbix users policies create --help')
        }

        // The Hub reads only the prefixed id here (ResourcePattern: acc_… / pr_…); a profile may hold another form.
        if (!value.startsWith(prefix)) {
          throw usageError(`Cannot fill ${parts[at]} in "${resource}": "${value}" is not a${what === 'account' ? 'n account' : ' project'} id (${prefix}…).`, hint, 'norbix users policies create --help')
        }

        parts[at] = value
        changed = true
      }

      fill(0, ACCOUNT_PLACEHOLDERS, ids.accountId, 'account', 'acc_', 'Pass --account acc_… (`norbix whoami` shows it), or write * in its place: *:*:… never reaches beyond your own account and project.')
      fill(1, PROJECT_PLACEHOLDERS, ids.projectId, 'project', 'pr_', 'Pass --project pr_…, or write * in its place: *:*:… never reaches beyond your own account and project.')
      resources[i] = parts.join(':')
    }
  }

  return changed ? JSON.stringify(doc) : documentJson
}
