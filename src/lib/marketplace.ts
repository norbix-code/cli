import {usageError} from './cli-error.js'
import {readJsonInput} from './json.js'

/** Helpers shared by the `norbix code marketplace` commands. */

/** The gateway's `MarketplaceCategory` members (the `--category` options). */
export const MARKETPLACE_CATEGORIES = [
  'Other', 'Crm', 'Erp', 'Marketing', 'Communication', 'Productivity', 'Storage', 'Analytics',
  'Identity', 'Payments', 'DevTools', 'Ai', 'Files', 'Database', 'Calendar',
]

/** The gateway's `MarketplaceTransport` members (the `--transport` options). */
export const MARKETPLACE_TRANSPORTS = ['Mcp', 'Rest', 'Code', 'Internal', 'Sdk']
export const MARKETPLACE_KINDS = ['Connector', 'Workflow']

/** The gateway's refusal of a reference that is missing or that the listing does not declare. */
export const REFERENCE_REFUSED = 'CM-ERRORS-MARKETPLACE-036'

/** The value types a declared input may have (`MarketplaceFunctionParameterDto.type`). */
export const INPUT_TYPES = ['string', 'number', 'boolean', 'object', 'array']

/**
 * Repeated `--flag key=value` → `{key: value}`. The first `=` splits; the
 * value may contain more. Undefined when the flag was not given.
 */
export function parseKeyValues(values: string[] | undefined, flagName: string): Record<string, string> | undefined {
  if (!values?.length) return undefined
  const bag: Record<string, string> = {}
  for (const pair of values) {
    const at = pair.indexOf('=')
    if (at < 1) {
      throw usageError(`--${flagName} must look like key=value, got "${pair}".`, `e.g. --${flagName} databaseIntegrationId=int_6rBACnEaxQ0x1jTiHtAuWV`)
    }

    bag[pair.slice(0, at)] = pair.slice(at + 1)
  }

  return bag
}

/**
 * Repeated `--ref key=value` → `{key: value}`, the first `=` splits. Stricter
 * than parseKeyValues: a reference with no value, or given twice, is a mistake
 * here, and it is refused before anything is sent.
 */
export function parseReferences(values: string[] | undefined): Record<string, string> {
  const example = 'e.g. --ref orders=orders --ref thanks=tmpl_3TKDGIwDEpWXROwKr2PBut'
  const references: Record<string, string> = {}
  for (const pair of values ?? []) {
    const at = pair.indexOf('=')
    const value = pair.slice(at + 1)
    if (at < 1 || value === '') throw usageError(`--ref must look like key=value, got "${pair}".`, example)

    const key = pair.slice(0, at)
    if (Object.hasOwn(references, key)) throw usageError(`--ref ${key} is given twice.`, 'A reference takes one value.')
    references[key] = value
  }

  return references
}

/** What a workflow listing wants, one reference a line, for the hint of a refusal. Undefined when it declares none. */
export function wantedReferences(listing: unknown): string | undefined {
  const declared = (listing as {workflow?: {references?: Array<{key?: string; kind?: string; label?: string}>}} | undefined)?.workflow?.references
  if (!declared?.length) return undefined

  const lines = declared.map((r) => `  --ref ${r.key}=<${r.kind}>${r.label ? `  ${r.label}` : ''}`)
  return ['This listing wants:', ...lines].join('\n')
}

/**
 * The function's `arguments` (a `string → string` bag on the wire): a JSON
 * object from `--arguments` (inline, @file or -), then each `--arg key=value`
 * on top. A non-string JSON value is sent as its JSON text — `{"filter":
 * {"status":"paid"}}` becomes `filter: '{"status":"paid"}'`, `pageSize: 20`
 * becomes `"20"` — which is what the family forms store.
 */
export async function readArguments(flags: {arguments?: string; arg?: string[]}): Promise<Record<string, string> | undefined> {
  let bag: Record<string, string> | undefined
  if (flags.arguments) {
    const parsed = JSON.parse(await readJsonInput(flags.arguments, 'arguments')) as unknown
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw usageError('--arguments must be a JSON object.', `e.g. --arguments '{"collection":"orders","filter":{"status":"paid"}}'`)
    }

    bag = {}
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (value === null || value === undefined) continue
      bag[key] = typeof value === 'string' ? value : JSON.stringify(value)
    }
  }

  const pairs = parseKeyValues(flags.arg, 'arg')
  if (pairs) bag = {...bag, ...pairs}
  return bag
}

export interface DeclaredInput {
  name: string
  type: string
  isRequired: boolean
}

/** Repeated `--input name[:type[:required]]` → declared invocation inputs. Type defaults to string. */
export function parseInputs(values: string[] | undefined): DeclaredInput[] | undefined {
  if (!values?.length) return undefined
  return values.map((spec) => {
    const [name, type = 'string', flag, ...rest] = spec.split(':')
    if (!name || rest.length > 0 || !INPUT_TYPES.includes(type) || (flag !== undefined && flag !== 'required')) {
      throw usageError(
        `--input "${spec}" is not name[:type[:required]].`,
        `type is one of ${INPUT_TYPES.join(', ')}; e.g. --input orderNo:string:required`,
      )
    }

    return {name, type, isRequired: flag === 'required'}
  })
}

interface StepResult {
  key?: string
  label?: string
  requiredForFunctions?: boolean
  succeeded?: boolean
  skipped?: boolean
  message?: string
}

/**
 * The add-functions gate after a validation run: open when every step the
 * listing marks `requiredForFunctions` ran green (the server refuses Add with
 * CM-ERRORS-MARKETPLACE-013 otherwise). `blocking` names the keys that keep it shut.
 */
export function functionsGate(res: unknown): {open: boolean; blocking: string[]} {
  const steps = stepsOf(res) ?? []
  const blocking = steps.filter((s) => s.requiredForFunctions && !(s.succeeded && !s.skipped)).map((s) => s.key ?? s.label ?? '?')
  return {open: blocking.length === 0, blocking}
}

/**
 * `connections validate` for the terminal: one line per step in the listing's
 * order — state (ok / failed / skipped), key, label, "required" when it gates
 * Add, the message — then the gate line.
 */
export function formatValidation(res: unknown): string {
  const steps = stepsOf(res)
  if (!steps) {
    return `${JSON.stringify(res, null, 2)}\nThis Hub reported no validation steps.`
  }

  const lines = steps.map((s) => {
    const state = s.skipped ? 'skipped' : s.succeeded ? 'ok' : 'failed'
    const required = s.requiredForFunctions ? ' (required)' : ''
    const message = s.message ? ` — ${s.message}` : ''
    return `${state.padEnd(7)} ${s.key ?? ''}  ${s.label ?? ''}${required}${message}`
  })
  const gate = functionsGate(res)
  lines.push(
    '',
    gate.open
      ? 'Functions: can be added.'
      : `Functions: blocked until these required steps pass: ${gate.blocking.join(', ')}.`,
  )
  return lines.join('\n')
}

function stepsOf(res: unknown): StepResult[] | undefined {
  const steps = (res as {steps?: unknown} | null | undefined)?.steps
  return Array.isArray(steps) ? (steps as StepResult[]) : undefined
}

/** What `runs --details` says for a row whose run wrote no log lines. */
export const RUN_DETAILS_NEED_LOGS = "details need the project's logs on"

/** One log line of a run's details (a `TenantLogEntryDto` from GET /logs/audit). */
export interface RunDetailLine {
  timestamp?: string
  level?: string
  eventCode?: string
  title?: string
  message?: string
  meta?: Record<string, string>
}

/** A run row with its details: the log lines, or `null` plus the note when the run has none. */
export type RunWithDetails = Record<string, unknown> & {details: RunDetailLine[] | null; detailsNote?: string}

/**
 * Only a row with `hasDetails: true` and a `correlationId` has log lines: they
 * are written only while the environment's Norbix Logging is on.
 */
export function runCorrelationWithDetails(run: unknown): string | undefined {
  const row = run as {hasDetails?: unknown; correlationId?: unknown} | null | undefined
  return row?.hasDetails === true && typeof row.correlationId === 'string' && row.correlationId !== ''
    ? row.correlationId
    : undefined
}

/**
 * `runs --details` for the terminal: each row as JSON (a Sandbox-vendor `input`
 * pretty-printed under it, as without --details), then its log lines — one line
 * each (time, level, event code, title) with `meta` indented — or the note.
 */
export function formatRunsWithDetails(runs: RunWithDetails[]): string {
  if (runs.length === 0) return 'No runs.'
  return runs
    .map((run) => {
      const {details, detailsNote, input, ...row} = run
      const parts = [JSON.stringify(row, null, 2)]
      if (typeof input === 'string') parts.push(`input:\n${indentText(prettyJson(input))}`)
      if (details === null) {
        parts.push(`details: ${detailsNote ?? RUN_DETAILS_NEED_LOGS}`)
      } else if (details.length === 0) {
        parts.push('details: no log lines under this correlation id')
      } else {
        parts.push(
          'details:',
          ...details.map((line) => {
            const head = `  ${line.timestamp ?? ''} ${line.level ?? ''} ${line.eventCode ?? ''}  ${line.title ?? ''}`.trimEnd()
            const meta = line.meta && Object.keys(line.meta).length > 0 ? `\n${indentText(JSON.stringify(line.meta, null, 2), '    ')}` : ''
            return `${head}${meta}`
          }),
        )
      }

      return parts.join('\n')
    })
    .join('\n\n')
}

function prettyJson(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}

function indentText(text: string, pad = '  '): string {
  return text
    .split('\n')
    .map((line) => `${pad}${line}`)
    .join('\n')
}

/** One tool of an MCP connection's stored catalog (`MarketplaceMcpToolDto`, route 24). */
export interface McpToolRow {
  name?: string
  title?: string
  description?: string
  inputSchema?: string
  readOnlyHint?: boolean
  destructiveHint?: boolean
}

/**
 * What a tool may do, from the server's own hints: `read-only` when it says
 * readOnlyHint, else `writes` (the MCP default), `writes (destructive)` when it
 * also says destructiveHint. Hints are the server's claims, not a guarantee.
 */
export function toolAccess(tool: McpToolRow): string {
  if (tool.readOnlyHint === true) return 'read-only'
  return tool.destructiveHint === true ? 'writes (destructive)' : 'writes'
}

/**
 * `connections tools` for the terminal: a table of name, access and the first
 * line of the description (cut at 80 characters), then when the catalog was
 * listed, its hash, and a note when the gateway cut it at its limit.
 */
export function formatToolCatalog(res: unknown): string {
  const catalog = (res ?? {}) as {tools?: unknown; listedAt?: string; catalogHash?: string; truncated?: boolean}
  const tools = Array.isArray(catalog.tools) ? (catalog.tools as McpToolRow[]) : []
  if (tools.length === 0) return 'No tools in the stored catalog.'

  const rows = tools.map((t) => {
    const first = (t.description ?? t.title ?? '').split('\n')[0]!.trim()
    return {name: t.name ?? '?', access: toolAccess(t), description: first.length > 80 ? `${first.slice(0, 79)}…` : first}
  })
  const nameWidth = Math.max(4, ...rows.map((r) => r.name.length))
  const accessWidth = Math.max(6, ...rows.map((r) => r.access.length))
  const lines = [
    `${'NAME'.padEnd(nameWidth)}  ${'ACCESS'.padEnd(accessWidth)}  DESCRIPTION`,
    ...rows.map((r) => `${r.name.padEnd(nameWidth)}  ${r.access.padEnd(accessWidth)}  ${r.description}`.trimEnd()),
    '',
    `${tools.length} tool${tools.length === 1 ? '' : 's'}${catalog.listedAt ? `, listed ${catalog.listedAt}` : ''}${catalog.catalogHash ? `, catalog ${catalog.catalogHash}` : ''}.`,
  ]
  if (catalog.truncated) lines.push('The server offered more tools than the gateway keeps; the list is cut.')
  lines.push('Add one as a function: norbix code marketplace functions add --connection <int_id> --key <tool name> --arg <name>=<value>')
  return lines.join('\n')
}

/** The packages a role can hold on a connection (`MarketplaceAccessLevel` without `Manage`, which is a flag). */
export const ACCESS_PACKAGES = ['None', 'Viewer', 'FunctionsOnly', 'ReadOnly', 'FullAccess']

/**
 * `--package` / `--from` → the gateway's `MarketplaceAccessLevel` name. Case,
 * dashes, underscores and spaces are ignored, so `read-only`, `ReadOnly` and
 * `readonly` all mean `ReadOnly`.
 */
export function parseAccessPackage(value: string, flagName: string): string {
  const key = value.replace(/[\s_-]/g, '').toLowerCase()
  const match = ACCESS_PACKAGES.find((p) => p.toLowerCase() === key)
  if (!match) {
    throw usageError(
      `--${flagName} must be one of ${ACCESS_PACKAGES.join(', ')}, got "${value}".`,
      `e.g. --${flagName} read-only`,
    )
  }

  return match
}

interface AccessRoleRow {
  roleId?: string
  name?: string
  scope?: string
  isSystem?: boolean
  fixed?: boolean
  package?: string
  isCustom?: boolean
  manage?: boolean
  custom?: Array<{policyId?: string; name?: string; usedByRoles?: number}>
  defaultNotApplied?: string
  canChange?: boolean
}

/** A package name for people: `FunctionsOnly` → `Functions only`, `ReadOnly` → `Read-only`. */
export function accessPackageLabel(value: string | undefined): string {
  switch (value) {
    case 'Viewer': return 'Viewer'
    case 'FunctionsOnly': return 'Functions only'
    case 'ReadOnly': return 'Read-only'
    case 'FullAccess': return 'Full access'
    case 'Manage': return 'Manage'
    default: return '—'
  }
}

/** What one role holds, in one cell: the package, `+ Manage`, `Custom`, `fixed`. */
export function accessCell(role: AccessRoleRow): string {
  const parts = [accessPackageLabel(role.package)]
  if (role.manage) parts.push('+ Manage')
  if (role.isCustom) parts.push(`+ Custom (${(role.custom ?? []).map((c) => c.name ?? c.policyId ?? '?').join(', ')})`)
  if (role.fixed) parts.push('(fixed)')
  return parts.join(' ')
}

/**
 * `connections access` for the terminal: whether you may change access at all
 * (`canManage`), one row per role (name, scope, access, role id; `(not by you)`
 * on a row you may not change), a note per row whose safe default was not
 * applied, the packages that exist, the tools that cannot be granted alone, the
 * tools whose class comes from the preset's own list (`curated`) and the tools
 * the preset keeps out of Full access (`excludedFromFullAccess`).
 */
export function formatAccessMatrix(res: unknown): string {
  const matrix = (res ?? {}) as {
    canManage?: boolean
    roles?: AccessRoleRow[]
    packages?: Array<{kind?: string; policyId?: string; name?: string; exists?: boolean}>
    tools?: Array<{name?: string; readOnly?: boolean; grantable?: boolean; curated?: boolean; excludedFromFullAccess?: boolean}>
    functions?: Array<{functionId?: string; name?: string; functionKey?: string}>
  }
  const roles = Array.isArray(matrix.roles) ? matrix.roles : []
  if (roles.length === 0) return 'No roles in the access matrix.'

  // A row you may not change says so — only when you may change some rows (otherwise the line above the table says it once).
  const notByYou = (r: AccessRoleRow) => matrix.canManage === true && r.canChange === false && !r.fixed
  const rows = roles.map((r) => ({
    name: r.name ?? '?', scope: r.scope ?? 'account', access: `${accessCell(r)}${notByYou(r) ? ' (not by you)' : ''}`, id: r.roleId ?? '',
  }))
  const w = {
    name: Math.max(4, ...rows.map((r) => r.name.length)),
    scope: Math.max(5, ...rows.map((r) => r.scope.length)),
    access: Math.max(6, ...rows.map((r) => r.access.length)),
  }
  const lines: string[] = []
  if (matrix.canManage === false) {
    lines.push('You cannot change access on this connection (it needs marketplace:manage on the connection and membership:managePolicies).', '')
  }

  lines.push(
    `${'ROLE'.padEnd(w.name)}  ${'SCOPE'.padEnd(w.scope)}  ${'ACCESS'.padEnd(w.access)}  ROLE ID`,
    ...rows.map((r) => `${r.name.padEnd(w.name)}  ${r.scope.padEnd(w.scope)}  ${r.access.padEnd(w.access)}  ${r.id}`),
  )
  for (const r of roles) {
    if (r.defaultNotApplied) lines.push('', `${r.name ?? r.roleId}: ${r.defaultNotApplied}`)
  }

  const packages = Array.isArray(matrix.packages) ? matrix.packages : []
  if (packages.length > 0) {
    lines.push('', `Packages: ${packages.map((p) => `${accessPackageLabel(p.kind)}${p.exists ? '' : ' (not written yet)'}`).join(', ')}.`)
  }

  const tools = Array.isArray(matrix.tools) ? matrix.tools : []
  const functions = Array.isArray(matrix.functions) ? matrix.functions : []
  lines.push(`${tools.length} tool${tools.length === 1 ? '' : 's'} (${tools.filter((t) => t.readOnly).length} read-only), ${functions.length} function${functions.length === 1 ? '' : 's'}.`)
  const notGrantable = tools.filter((t) => t.grantable === false).map((t) => t.name ?? '?')
  if (notGrantable.length > 0) lines.push(`Only through Full access (the name cannot be granted alone): ${notGrantable.join(', ')}.`)
  const curated = tools.filter((t) => t.curated === true).map((t) => `${t.name ?? '?'} (${t.readOnly ? 'read-only' : 'writes'})`)
  if (curated.length > 0) lines.push(`Classed by the preset's own list, not the server's hint: ${curated.join(', ')}.`)
  const excluded = tools.filter((t) => t.excludedFromFullAccess === true).map((t) => t.name ?? '?')
  if (excluded.length > 0) lines.push(`Kept out of Full access and Functions only (tick them in a custom policy): ${excluded.join(', ')}.`)
  if (matrix.canManage !== false) lines.push('Change a role: norbix code marketplace connections access set <int_id> --role <role id> --package read-only [--manage]')
  return lines.join('\n')
}

/** What the gateway did with the vendor token, in words (route 30 `revoke`). */
export function revokeOutcome(revoke: string | null | undefined): string {
  switch (revoke) {
    case 'Revoked': return 'the vendor revoked the token'
    case 'NoRevocationEndpoint': return 'the vendor has no way to revoke it, so it was only deleted here'
    case 'Failed': return 'the vendor did not confirm the revoke; the token was deleted here anyway'
    default: return 'there was no token to revoke'
  }
}

/** The gateway's `MarketplaceListingSource` members; `--source` takes them in any case. */
export const MARKETPLACE_SOURCES = ['Norbix', 'Mcp', 'Composio']

/** `--source composio` → `Composio` (the wire value). Unknown values are refused before any call. */
export function parseSource(value: string): string {
  const match = MARKETPLACE_SOURCES.find((s) => s.toLowerCase() === value.trim().toLowerCase())
  if (!match) {
    throw usageError(
      `--source "${value}" is not a listing source.`,
      `Use one of: ${MARKETPLACE_SOURCES.map((s) => s.toLowerCase()).join(', ')} (repeat --source for more).`,
    )
  }
  return match
}

interface CategoryRow {
  key?: string
  title?: string
  description?: string
  listings?: number
  connected?: number
  ready?: number
}

/**
 * Route 31 as a table: one row per category key with its listings, the
 * project's connections and ready functions in this environment, then the
 * catalog size the host reports (`totalListings`, never a fixed number).
 */
export function formatCategories(res: unknown): string {
  const answer = (res ?? {}) as {totalListings?: number; categories?: CategoryRow[]}
  const rows = answer.categories ?? []
  const total = answer.totalListings ?? 0
  if (rows.length === 0) return `No categories. This host shows ${total} listing${total === 1 ? '' : 's'}.`
  const head = ['KEY', 'TITLE', 'LISTINGS', 'CONNECTED', 'READY']
  const body = rows.map((r) => [r.key ?? '', r.title ?? '', String(r.listings ?? 0), String(r.connected ?? 0), String(r.ready ?? 0)])
  const widths = head.map((h, i) => Math.max(h.length, ...body.map((b) => b[i]!.length)))
  const line = (cells: string[]) => cells.map((c, i) => c.padEnd(widths[i]!)).join('  ').trimEnd()
  return [
    line(head),
    ...body.map((b) => line(b)),
    '',
    `This host shows ${total} listing${total === 1 ? '' : 's'} in all (a listing may sit in more than one category).`,
    'Next: norbix code marketplace discover --category <key>',
  ].join('\n')
}

interface DiscoveryTool {
  key?: string
  name?: string
  readOnly?: boolean
}

interface DiscoveryItem {
  source?: string
  vendor?: string
  title?: string
  listingViewId?: string
  integrationViewId?: string
  functionViewId?: string
  toolKey?: string
  readOnly?: boolean
  nextStep?: string
  missing?: string[]
  tools?: DiscoveryTool[]
  moreTools?: number
}

/** The three groups of route 32, in the order an AI or a person acts on them. */
const DISCOVERY_GROUPS: Array<{key: 'ready' | 'onConnection' | 'notConnected'; title: string}> = [
  {key: 'ready', title: 'Ready — call it'},
  {key: 'onConnection', title: 'On a connection — add it as a function first'},
  {key: 'notConnected', title: 'Not connected — enable the listing first'},
]

function discoveryItemLines(item: DiscoveryItem): string[] {
  const name = [item.title ?? item.listingViewId ?? '?', item.toolKey].filter(Boolean).join(' · ')
  const head = `  ${name} (${[item.source, item.vendor].filter(Boolean).join(', ')})${item.readOnly ? ' read-only' : ''}`
  const ids = [item.functionViewId, item.integrationViewId, item.listingViewId].filter(Boolean).join('  ')
  const lines = [head, `    next: ${item.nextStep ?? '?'}${item.missing?.length ? `  missing: ${item.missing.join(', ')}` : ''}${ids ? `  ids: ${ids}` : ''}`]
  const tools = item.tools ?? []
  if (tools.length > 0 || item.moreTools) {
    const names = tools.map((t) => `${t.key ?? '?'}${t.readOnly ? ' (read)' : ''}`).join(', ')
    const more = item.moreTools ? `${names ? ' ' : ''}+${item.moreTools} more` : ''
    lines.push(`    tools: ${names}${more}`)
  }
  return lines
}

/**
 * Route 32 in words: the three groups with each item's next step and what
 * is missing, then the paging token when there is more.
 */
export function formatDiscovery(res: unknown): string {
  const answer = (res ?? {}) as Record<string, unknown> & {hasMore?: boolean; startingAfter?: string}
  const lines: string[] = []
  for (const group of DISCOVERY_GROUPS) {
    const items = (answer[group.key] as DiscoveryItem[] | undefined) ?? []
    lines.push(`${group.title} (${items.length})`)
    for (const item of items) lines.push(...discoveryItemLines(item))
  }
  if (answer.hasMore && answer.startingAfter) lines.push('', `More: add --starting-after ${answer.startingAfter}`)
  return lines.join('\n')
}
