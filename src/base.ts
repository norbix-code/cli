import {existsSync} from 'node:fs'
import {join} from 'node:path'

import {Norbix, projectApiBaseUrl} from '@norbix.ai/ts'
import {Command, Flags, ux} from '@oclif/core'

import {CliError, formatErrorText, toEnvelope, usageError} from './lib/cli-error.js'
import {checkEnv, envsOf, promotionOrderOf, type EnvSource} from './lib/env-rule.js'
import {EXIT} from './lib/exit-codes.js'
import {
  DEFAULT_HOST,
  cachedHost,
  cachedProjectEnvs,
  cachedPromotionOrder,
  cachedProjectRegion,
  forgetProjectEnvs,
  saveProjectEnvs,
  fetchProjectRegion,
  saveProjectRegion,
  forgetHost,
  hostKey,
  isDefaultHost,
  normalizeHost,
  regionalEndpoints,
  resolveHost,
  type HostInfo,
} from './lib/hosts.js'
import {cleanVersion, resolveHubEndpoint, splitVersionedUrl, type HubEndpoint} from './lib/hub-version.js'
import {
  DEFAULT_API_URL,
  DEFAULT_HUB_URL,
  findSession,
  hubSessions,
  isSessionRefreshable,
  isSessionUsable,
  readProfiles,
  readSession,
  sessionKey,
  writeSession,
  type Profile,
  type Session,
} from './lib/profiles.js'
import {CONTEXT_MD, syncContext, type ContextRequest} from './lib/agent-context.js'
import {SessionRefresher} from './lib/session-auth.js'
import {PROMOTED_CONTENT_COMMANDS, lowerEnvOf, promotionHint} from './lib/promotion.js'
import {readStore, type StoredConfig} from './lib/store.js'

/** One link of the SDK's transport middleware chain. */
type NorbixMiddleware = (ctx: {
  url: string
  init: RequestInit
  attempt: number
  next: () => Promise<Response>
}) => Promise<Response>

/** One project of the account, as the "no project" hint and `login` show it. */
export interface ProjectChoice {
  id: string
  name?: string
  /** The project's primary region code (e.g. nb-eu-germany), when the Hub sent it. */
  region?: string
}

/** What `adoptOnlyProject` did: saved the one project, or found none / several. */
export interface ProjectAdoption {
  state: 'saved' | 'one' | 'several' | 'none' | 'not checked'
  projects: ProjectChoice[]
  projectId?: string
  /** The saved project's region (norbix.ai only). */
  region?: string
}

/** "No project ID configured" — `catch` adds the account's projects to its hint. */
class NoProjectError extends CliError {
  constructor(readonly flags: GlobalFlags) {
    super({
      exit: EXIT.USAGE,
      code: 'USAGE_ERROR',
      message: 'No project ID configured.',
      hint: 'Run `norbix login` (or `norbix configure`), pass --project <id>, set NORBIX_PROJECT_ID, or save one: norbix config set project_id <id>.',
      docs: 'norbix account projects --help',
    })
  }
}

/** Stands in for a projectId the SDK constructor insists on; never sent. */
const NO_PROJECT_PLACEHOLDER = 'no-project'

/** Removes the project headers the SDK adds for the placeholder projectId. */
export const dropProjectHeaders = async (ctx: {
  init: RequestInit
  next: () => Promise<Response>
}): Promise<Response> => {
  const headers = new Headers(ctx.init.headers)
  headers.delete('norbix-project-id')
  ctx.init.headers = headers
  return ctx.next()
}

export interface GlobalFlags {
  host?: string
  project?: string
  env?: string
  prod?: boolean
  region?: string
  language?: string
  'api-key'?: string
  account?: string
  profile?: string
  'dry-run'?: boolean
  yes?: boolean
}

export interface ResolvedContext {
  projectId?: string
  /**
   * The project named by --project / NORBIX_PROJECT_ID or the profile —
   * never one taken from a stored sign-in. `login` signs in for exactly this.
   */
  requestedProjectId?: string
  accountId?: string
  env?: string
  /** Where `env` came from (the env rule: src/lib/env-rule.ts). */
  envSource: EnvSource
  region?: string
  apiKey?: string
  bearerToken?: string
  /**
   * Api / Hub base URLs for the calls, no version. On norbix.ai the Api URL is
   * the project's own host (`pr-<hex>.api.norbix.ai`); the Hub URL is regional
   * when a region is set.
   */
  apiUrl: string
  hubUrl: string
  /** The host the CLI was pointed at, as an origin: `https://cloud.finlo.space`. */
  host: string
  /** Where the host came from. */
  hostSource: 'flag/env' | `profile [${string}]` | 'deprecated url' | 'default'
  /** The Hub's key — the first part of its session file names: `hub.finlo.space`. */
  hubKey: string
  /**
   * The session file in use (`hub.finlo.space@<project>`, or `hub.finlo.space`
   * for a sign-in made with no project) — or, with no sign-in yet, the file a
   * `norbix login` for the requested project would write.
   */
  sessionKey: string
  /** What discovery learned about the Hub; undefined when nothing is known yet. */
  hostInfo?: HostInfo
  /** The Hub that signs in, refreshes and revokes (not regional), no version. */
  authHubUrl: string
  /** Deprecated settings in use (profile api_url / hub_url, NORBIX_API_URL / NORBIX_HUB_URL). */
  deprecations: string[]
  /** True when api/hub use the default *.norbix.ai domains (then region is required). */
  usesDefaultEndpoints: boolean
  filesIntegrationId?: string
  /** Where the auth came from — shown by `whoami` so there is never mystery. */
  authSource: 'flag/env api key' | 'session' | `profile [${string}]` | 'legacy config' | 'none'
  profileName?: string
  userName?: string
  /**
   * The login session in use (authSource 'session'). Holds tokens: read
   * fields from it, never print or return it whole.
   */
  session?: Session
  /**
   * Hub version set by hand (`NORBIX_HUB_VERSION`, profile `hub_version`) or
   * taken from a Hub URL that ends in `/vN`; else undefined (discovered from /echo).
   */
  hubVersion?: string
  /** API version from an API URL that ends in `/vN`; else undefined (the SDK default). */
  apiVersion?: string
  stored: StoredConfig
}

/** The HTTP request a dry run would have sent (Authorization redacted). */
export interface DryRunRequest {
  method: string
  url: string
  headers: Record<string, string>
  body?: unknown
}

/** What `--dry-run` prints: the SDK call and the HTTP request behind it. */
export interface DryRunReport {
  dryRun: true
  /** `api.membership.deleteUser` — or a local action like `config.set`. */
  method: string
  request: unknown
  http?: DryRunRequest
  /** Only for commands whose input the Hub can check without writing (schema bundles). */
  validation?: DryRunValidation
}

/** The Hub's read-only check of a dry run's input (`validateSchema`). */
export interface DryRunValidation {
  /** `hub.account.validateSchema` — or why nothing was checked. */
  checkedWith?: string
  checked: boolean
  valid?: boolean
  issues?: Array<{where?: string; code?: string; message?: string}>
  collections?: string[]
  /** Schema design warnings (bare-text email, link, language, currency, country, user id); never make it invalid. */
  warnings?: string[]
  /** Why the input was not checked (no bundleJson, the check failed). */
  note?: string
}

/** Thrown by the dry-run middleware instead of sending; caught in `catch`. */
class DryRunStop extends Error {
  constructor(readonly http: DryRunRequest) {
    super('dry run')
    this.name = 'DryRunStop'
  }
}

/**
 * Base class for every Norbix CLI command.
 *
 * Resolution (AUTH_DESIGN.md):
 *   profile  --profile / NORBIX_PROFILE, else [default] (when it is for the
 *            same host).
 *   host     --host / NORBIX_HOST → profile `host` → deprecated api_url /
 *            hub_url → hub.norbix.ai. Discovery (lib/hosts.ts) turns it into
 *            the Hub and Api addresses; it runs in `init`, so `resolveContext`
 *            stays synchronous.
 *   auth     --api-key / NORBIX_API_KEY → profile api_key → the browser
 *            session of that host's Hub (~/.norbix/sessions/<hub>.json) →
 *            the old per-OS config.json.
 *   values   flags / NORBIX_* → profile → session → old config.json.
 *
 * Agent contract (docs/agent-contract.md): never hang, never act silently,
 * one JSON document on stdout with --json, documented exit codes.
 */
/** Words that mean "show all" when typed where an id goes (see BaseCommand.listWordInIdSlot). */
const LIST_WORDS = new Set(['list', 'ls'])

export abstract class BaseCommand extends Command {
  static enableJsonFlag = true

  static baseFlags = {
    host: Flags.string({
      description: 'Norbix host: your dashboard or Hub address (default hub.norbix.ai)',
      env: 'NORBIX_HOST',
      helpGroup: 'GLOBAL',
    }),
    project: Flags.string({
      description: 'Project ID',
      env: 'NORBIX_PROJECT_ID',
      helpGroup: 'GLOBAL',
    }),
    env: Flags.string({
      description:
        'Project environment (e.g. PROD, TEST). Required when the project has more than one (`norbix env list`); optional when it has only PROD',
      env: 'NORBIX_ENV',
      helpGroup: 'GLOBAL',
    }),
    prod: Flags.boolean({
      description: 'Short for --env PROD',
      helpGroup: 'GLOBAL',
    }),
    region: Flags.string({
      description: 'Region code (e.g. nb-eu-germany)',
      env: 'NORBIX_REGION',
      helpGroup: 'GLOBAL',
    }),
    language: Flags.string({
      description: 'Language to read translated content in, sent as Accept-Language (e.g. lt, or "lt-LT, en;q=0.8"); the project default when unset',
      env: 'NORBIX_LANGUAGE',
      helpGroup: 'GLOBAL',
    }),
    'api-key': Flags.string({
      description: 'API key (overrides profile and session)',
      env: 'NORBIX_API_KEY',
      helpGroup: 'GLOBAL',
    }),
    account: Flags.string({
      description: 'Account ID (needed for account-scoped hub endpoints)',
      env: 'NORBIX_ACCOUNT_ID',
      helpGroup: 'GLOBAL',
    }),
    profile: Flags.string({
      description: 'Use this profile from ~/.norbix/config',
      env: 'NORBIX_PROFILE',
      helpGroup: 'GLOBAL',
    }),
  }

  /** Flags of a command that changes something but needs no confirmation (create, update, archive). */
  static dryRunFlags = {
    'dry-run': Flags.boolean({
      description: 'Resolve auth, region and project and print the request that would be sent; send nothing. The server does not check the values',
      default: false,
    }),
  }

  /**
   * Flags of a command that asks first — a destructive one (delete, stop, regenerate, block, disable),
   * or `hub` / `api` / `raw`, which ask before a billing call and every delete: confirmation + dry run.
   */
  static mutatingFlags = {
    yes: Flags.boolean({
      char: 'y',
      description: 'Skip the confirmation prompt (required in non-interactive shells)',
      default: false,
    }),
    ...BaseCommand.dryRunFlags,
  }

  /** The SDK call captured by a dry run, filled by the client proxy. */
  private dryRunCall?: {method: string; request: unknown}
  /** A dry run's input check, set by the command before the stopped call. */
  protected dryRunValidation?: DryRunValidation

  protected readStore(): StoredConfig {
    return readStore(this.config.configDir)
  }

  /** The id of this command as the user types it: `users delete`. */
  protected get commandName(): string {
    return (this.id ?? '').replaceAll(':', ' ')
  }

  /**
   * True only when a human can answer a prompt: both stdout and stdin are a
   * terminal, not CI, not --json. Anything else is an agent or a script.
   */
  protected isInteractive(): boolean {
    return Boolean(process.stdout.isTTY && process.stdin.isTTY) && !process.env.CI && !this.jsonEnabled()
  }

  /**
   * Ask before a destructive call. `--yes` skips it; a dry run needs none;
   * a non-interactive shell without `--yes` fails with exit 3 and sends
   * nothing; "no" at the prompt exits 9.
   */
  protected async confirmOrFail(message: string, flags: {yes?: boolean; 'dry-run'?: boolean}): Promise<void> {
    if (flags.yes || flags['dry-run']) return
    if (!this.isInteractive()) {
      throw new CliError({
        exit: EXIT.CONFIRMATION_REQUIRED,
        code: 'CONFIRMATION_REQUIRED',
        message: `Confirmation required: ${message}`,
        hint: 'Re-run with --yes. Preview first with --dry-run.',
        docs: `norbix ${this.commandName} --help`,
      })
    }

    const {confirm} = await import('@inquirer/prompts')
    if (!(await confirm({message, default: false}))) {
      throw new CliError({exit: EXIT.CANCELLED, code: 'CANCELLED', message: 'Cancelled.'})
    }
  }

  /**
   * Report a dry run of a LOCAL action (config write, file write) — SDK calls
   * are captured automatically by `client()`. Prints the report and returns
   * it, so the command can `return this.dryRun(...)`.
   */
  protected dryRun(call: {method: string; request: unknown; http?: DryRunRequest}): DryRunReport {
    const report: DryRunReport = {dryRun: true, method: call.method, request: call.request}
    if (call.http) report.http = call.http
    this.printDryRun(report)
    return report
  }

  private printDryRun(report: DryRunReport): void {
    if (this.jsonEnabled()) return // oclif prints the returned value
    const lines = [`Dry run — nothing was sent.`, `Would call: ${report.method}`]
    if (report.http) {
      lines.push(`  ${report.http.method} ${report.http.url}`)
      if (report.http.body !== undefined) lines.push(`  body: ${JSON.stringify(report.http.body)}`)
    }

    lines.push(`Request: ${JSON.stringify(report.request, null, 2)}`)
    const v = report.validation
    if (v) {
      if (!v.checked) lines.push(`Not checked by the Hub: ${v.note ?? 'no input to check'}`)
      else if (v.valid) lines.push(`Checked by the Hub (${v.checkedWith}): valid${v.collections?.length ? ` — collections: ${v.collections.join(', ')}` : ''}.`)
      else {
        lines.push(`Checked by the Hub (${v.checkedWith}): NOT valid — the real call would fail:`)
        for (const i of v.issues ?? []) lines.push(`  - ${[i.where, i.code].filter(Boolean).join(' ')}${i.where || i.code ? ': ' : ''}${i.message ?? ''}`)
      }
    }

    this.log(lines.join('\n'))
  }

  /** Commands that never reach a Norbix server (config, profiles) set this to false: no discovery in `init`. */
  static discoversHost = true

  /**
   * `norbix login --profile <new>` starts a profile that is not in ~/.norbix/config yet (it is written when
   * the sign-in is saved); every other command refuses an unknown profile (review batch 5, item 18 a).
   */
  static createsProfile = false

  /** Discovery answers of this run, by host origin. */
  private hostInfos = new Map<string, {hubKey: string; info: HostInfo; from: string}>()
  /** Deprecation warnings already printed in this run. */
  private warned = new Set<string>()

  /**
   * Before `run`: find the Hub behind the host (cache, else network). A
   * parse error is left for `run` to report.
   */
  async init(): Promise<void> {
    await super.init()
    this.listWordInIdSlot()
    const ctor = this.constructor as typeof BaseCommand
    if (!ctor.discoversHost) return
    let flags: GlobalFlags
    // oclif's parse replaces this.argv with what it parsed; `run` needs the whole argv back.
    const argv = this.argv
    try {
      flags = (await this.parse(ctor as unknown as Parameters<typeof this.parse>[0], this.discoveryArgv())).flags as GlobalFlags
    } catch {
      return
    } finally {
      this.argv = argv
    }

    await this.prepareHost(flags)
  }

  /**
   * The word "list" (or "ls") typed where an id goes. People and AI tools write
   * `norbix users roles list` or `norbix email template list`, but those commands take an id
   * there, so "list" used to reach the Hub as an id ("Property Id creation failed"). When the id
   * is optional the word is dropped, which is the command's own "show all"; when it is required
   * the command stops here and names the command that lists them, if there is one.
   */
  private listWordInIdSlot(): void {
    const ctor = this.constructor as typeof BaseCommand & {args?: Record<string, {required?: boolean}>}
    const defs = Object.values(ctor.args ?? {})
    if (defs.length === 0) return
    const at = this.argv.findIndex((token, i) => LIST_WORDS.has(token.toLowerCase()) && !(this.argv[i - 1] ?? '').startsWith('-'))
    if (at < 0) return
    if (defs.every((d) => !d?.required)) {
      this.argv = this.argv.filter((_, i) => i !== at)
      return
    }

    const id = this.id ?? ''
    const lister = [`${id}s`, id.endsWith('y') ? `${id.slice(0, -1)}ies` : '', `${id}:list`]
      .filter(Boolean)
      .find((c) => this.config.findCommand(c))
    this.error(
      `"${this.argv[at]}" is not an id here. ${lister ? `To list them: norbix ${lister.replaceAll(':', ' ')}` : 'This command shows one item: give its id.'}`,
      {exit: 2},
    )
  }

  /** The argv `init` parses to find the host; commands that split their own argv (hub, api) pass the global part only. */
  protected discoveryArgv(): string[] {
    return this.argv
  }

  /** Discover the host `flags` point at, so `resolveContext` knows its Hub. */
  protected async prepareHost(flags: GlobalFlags, opts: {refresh?: boolean} = {}): Promise<void> {
    const target = this.pickTarget(flags)
    // Both addresses set by the deprecated settings: nothing to discover.
    if (target.hubOverride && target.apiOverride) return
    this.hostInfos.set(target.origin, await resolveHost(target.origin, opts))
    await this.prepareRegion(flags)
  }

  /**
   * On norbix.ai a region is required. When none is set, the project's
   * primary region is asked from the Hub once and cached, so --region is
   * optional there. Any failure keeps the old rule (assertEndpoints).
   */
  private async prepareRegion(flags: GlobalFlags): Promise<void> {
    const ctx = this.resolveContext(flags)
    if (!ctx.usesDefaultEndpoints || ctx.region || !ctx.projectId || !(ctx.apiKey || ctx.bearerToken)) return
    if (ctx.hostInfo?.source !== 'discovered' || flags['dry-run']) return
    let bearerToken = ctx.bearerToken
    try {
      bearerToken = (await this.sessionRefresher(ctx)?.ensureFresh()) ?? bearerToken
    } catch {
      return // the command itself reports an ended sign-in
    }

    const region = await fetchProjectRegion(await this.hubEndpoint(ctx), ctx.projectId, {...ctx, bearerToken})
    if (region) saveProjectRegion(ctx.hubKey, ctx.projectId, region)
  }

  /** Which profile applies: --profile, else [default]. */
  private selectProfile(flags: GlobalFlags): {prof: Profile; profileName?: string; explicit: boolean; isNew?: boolean} {
    const profiles = readProfiles()
    if (flags.profile) {
      if (!profiles[flags.profile] && (this.constructor as typeof BaseCommand).createsProfile) {
        return {prof: {}, profileName: flags.profile, explicit: true, isNew: true}
      }

      if (!profiles[flags.profile]) {
        throw usageError(
          `Profile "${flags.profile}" not found in ~/.norbix/config.`,
          `Run \`norbix login --profile ${flags.profile}\` to create it with a sign-in, or \`norbix profiles\` to list existing ones.`,
          'norbix profiles --help',
        )
      }

      return {prof: profiles[flags.profile], profileName: flags.profile, explicit: true}
    }

    return profiles.default ? {prof: profiles.default, profileName: 'default', explicit: false} : {prof: {}, explicit: false}
  }

  /**
   * The host and the profile that go with it. A profile is only used for
   * its own host: its API key is never sent to another one.
   */
  private pickTarget(flags: GlobalFlags): {
    origin: string
    hostSource: ResolvedContext['hostSource']
    prof: Profile
    profileName?: string
    explicit: boolean
    hubOverride?: string
    apiOverride?: string
    deprecations: string[]
  } {
    let {prof, profileName, explicit, isNew} = this.selectProfile(flags)
    const flagHost = flags.host?.trim() || undefined

    if (flagHost) {
      const origin = normalizeHost(flagHost)
      // A profile `login` is about to create has no host yet: it takes the one named here.
      if (profileName && !isNew) {
        const profOrigin = prof.host
          ? normalizeHost(prof.host)
          : prof.hub_url
            ? originOf(prof.hub_url)
            : normalizeHost(DEFAULT_HOST)
        if (!sameHub(origin, profOrigin)) {
          if (explicit) {
            throw usageError(
              `Profile "${profileName}" is for ${new URL(profOrigin).host}, but --host / NORBIX_HOST names ${new URL(origin).host}.`,
              `Drop one of them, or change the profile: norbix config set host ${new URL(origin).host} --profile ${profileName}.`,
              'norbix config --help',
            )
          }

          prof = {}
          profileName = undefined
        }
      }

      return {origin, hostSource: 'flag/env', prof, profileName, explicit, deprecations: []}
    }

    if (prof.host) {
      return {origin: normalizeHost(prof.host), hostSource: `profile [${profileName}]`, prof, profileName, explicit, deprecations: []}
    }

    // Deprecated for one release: full Api / Hub URLs instead of a host.
    const legacy = this.readStore()
    const envApi = process.env.NORBIX_API_URL?.trim() || undefined
    const envHub = process.env.NORBIX_HUB_URL?.trim() || undefined
    const pick = (fromProfile?: string, fromEnv?: string, fromLegacy?: string) =>
      explicit ? (fromProfile ?? fromEnv) : (fromEnv ?? fromProfile ?? fromLegacy)
    const hubOverride = pick(prof.hub_url, envHub, legacy.hubUrl)
    const apiOverride = pick(prof.api_url, envApi, legacy.apiUrl)

    const deprecations: string[] = []
    if (hubOverride && hubOverride === envHub) deprecations.push('NORBIX_HUB_URL')
    if (apiOverride && apiOverride === envApi) deprecations.push('NORBIX_API_URL')
    if ((hubOverride && hubOverride === prof.hub_url) || (apiOverride && apiOverride === prof.api_url)) {
      deprecations.push(`api_url / hub_url in profile [${profileName}]`)
    }

    if ((hubOverride && hubOverride === legacy.hubUrl) || (apiOverride && apiOverride === legacy.apiUrl)) {
      deprecations.push('apiUrl / hubUrl in the old config.json')
    }

    return {
      origin: hubOverride ? originOf(hubOverride) : normalizeHost(DEFAULT_HOST),
      hostSource: hubOverride ? 'deprecated url' : 'default',
      prof,
      profileName,
      explicit,
      hubOverride,
      apiOverride,
      deprecations,
    }
  }

  protected resolveContext(flags: GlobalFlags): ResolvedContext {
    const target = this.pickTarget(flags)
    const {prof, profileName, explicit} = target
    const legacy = this.readStore()
    this.warnDeprecated(target.deprecations, target.origin)

    // What discovery learned (in `init`), else whatever the cache holds.
    const known = target.hubOverride && target.apiOverride ? undefined : (this.hostInfos.get(target.origin) ?? cachedHost(target.origin))
    const info = known?.info
    const isDefault = isDefaultHost(target.origin)
    const hubFull = target.hubOverride ?? info?.hubUrl ?? (isDefault ? DEFAULT_HUB_URL : target.origin)
    const apiFull = target.apiOverride ?? info?.apiUrl ?? (isDefault ? DEFAULT_API_URL : target.origin)
    const hubKey = target.hubOverride ? hostKey(originOf(target.hubOverride)) : (known?.hubKey ?? hostKey(hubFull))

    // The browser sign-in of this Hub for the requested project — also for a
    // profile without an API key. The project is asked for BEFORE the session
    // is read: a sign-in made for another project is never used, and never
    // tells the next `norbix login` which project to ask for.
    const requestedProjectId = flags.project ?? prof.project_id
    // A named profile has its own sign-in (sup_2aFqRiZaQOBwlMLXbPWdeo).
    const found = findSession(hubKey, requestedProjectId, profileName)
    const stored = found?.session
    const session = isSessionUsable(stored) ? stored : undefined
    const sessionFile = found?.key ?? sessionKey(hubKey, requestedProjectId, profileName)

    const apiKeyOverride = flags['api-key']
    const bearerToken = apiKeyOverride || prof.api_key ? undefined : session?.bearerToken
    const legacyKey = explicit ? undefined : legacy.apiKey
    const apiKey = apiKeyOverride ?? prof.api_key ?? (bearerToken ? undefined : legacyKey)

    const authSource: ResolvedContext['authSource'] = apiKeyOverride
      ? 'flag/env api key'
      : prof.api_key
        ? `profile [${profileName ?? 'default'}]`
        : bearerToken
          ? 'session'
          : legacyKey
            ? 'legacy config'
            : 'none'

    const fromLegacy = <T>(value: T | undefined) => (explicit ? undefined : value)

    // A URL may be given with its version (`https://hub.example.com/v3`) or
    // without; the SDK adds the version itself, so it is split off here.
    const {base: apiUrlBase, version: apiUrlVersion} = splitVersionedUrl(apiFull)
    const {base: hubUrlBase, version: hubUrlVersion} = splitVersionedUrl(hubFull)

    const projectId = requestedProjectId ?? session?.projectId ?? fromLegacy(legacy.projectId)
    const region =
      flags.region ??
      prof.region ??
      session?.region ??
      fromLegacy(legacy.region) ??
      (projectId && info?.source === 'discovered' ? cachedProjectRegion(hubKey, projectId) : undefined)

    // The Hub lists its regions with their own addresses; the default
    // norbix.ai domains get a region subdomain when the Hub cannot be asked.
    const regional = info ? regionalEndpoints(info, region) : undefined
    const withRegion = (url: string, isDefaultUrl: boolean) =>
      isDefaultUrl && region ? url.replace('://', `://${region}.`) : url
    // A project's calls go to its own host (pr-<32 hex>.api.<domain>, the
    // project id written as hex): the load balancer's log holds the host only,
    // so this is how traffic is counted per project (devops
    // docs/tasks/clients-project-host.md, round 2). On norbix.ai always, with
    // no region label (its DNS record follows the project's region); on an
    // install that announces `apiUrlTemplate`, through that template; an
    // address somebody set follows the same rule (a norbix.ai address, a
    // template or a project's host); any other address is used as given.
    const discoveredTemplate = !target.apiOverride ? info?.apiUrlTemplate : undefined
    const sharedApiUrl = target.apiOverride
      ? withRegion(apiUrlBase, apiUrlBase === DEFAULT_API_URL)
      : discoveredTemplate
        ? splitVersionedUrl(discoveredTemplate).base
        : (regional?.apiUrl ?? withRegion(apiUrlBase, apiUrlBase === DEFAULT_API_URL))
    const apiUrl = projectApiBaseUrl(splitVersionedUrl(sharedApiUrl).base, projectId).project
    const hubUrl = target.hubOverride
      ? withRegion(hubUrlBase, hubUrlBase === DEFAULT_HUB_URL)
      : (regional?.hubUrl ?? withRegion(hubUrlBase, hubUrlBase === DEFAULT_HUB_URL))

    const usesDefaultEndpoints = apiUrlBase === DEFAULT_API_URL || hubUrlBase === DEFAULT_HUB_URL

    const {env, envSource} = this.resolveEnv(flags, {
      profile: prof.env,
      profileName,
      session: session?.env,
      legacy: fromLegacy(legacy.env),
    })

    return {
      usesDefaultEndpoints,
      projectId,
      requestedProjectId,
      accountId: flags.account ?? prof.account_id ?? session?.accountId ?? fromLegacy(legacy.accountId),
      env,
      envSource,
      region,
      apiKey,
      bearerToken,
      apiUrl: splitVersionedUrl(apiUrl).base,
      hubUrl: splitVersionedUrl(hubUrl).base,
      host: target.origin,
      hostSource: target.hostSource,
      hubKey,
      sessionKey: sessionFile,
      hostInfo: info,
      // Sign-in, refresh and revoke go to the Hub itself; with the built-in
      // norbix.ai addresses that is the regional Hub, as before discovery.
      authHubUrl: info?.source === 'discovered' && !target.hubOverride ? hubUrlBase : splitVersionedUrl(hubUrl).base,
      deprecations: target.deprecations,
      filesIntegrationId: prof.files_integration_id ?? fromLegacy(legacy.filesIntegrationId),
      authSource,
      profileName,
      userName: session?.userName,
      session: bearerToken ? session : undefined,
      hubVersion:
        cleanVersion(process.env.NORBIX_HUB_VERSION) ??
        cleanVersion(prof.hub_version) ??
        hubUrlVersion ??
        (target.hubOverride ? undefined : info?.hubVersion),
      apiVersion: apiUrlVersion ?? (target.apiOverride ? undefined : info?.apiVersion),
      stored: legacy,
    }
  }

  /**
   * The env of this run and where it came from: --prod, --env, NORBIX_ENV,
   * then a saved one (profile, `norbix env use` in the session, old config).
   */
  private resolveEnv(
    flags: GlobalFlags,
    saved: {profile?: string; profileName?: string; session?: string; legacy?: string},
  ): {env?: string; envSource: EnvSource} {
    const typedEnv = this.argv.some((a) => a === '--env' || a.startsWith('--env='))
    if (flags.prod) {
      if (typedEnv && flags.env && flags.env.trim().toUpperCase() !== 'PROD') {
        throw usageError(`--prod and --env ${flags.env} name different environments.`, 'Pass one of them.', 'norbix env list --help')
      }

      return {env: 'PROD', envSource: '--prod'}
    }

    const clean = (v?: string) => v?.trim().toUpperCase() || undefined
    if (clean(flags.env)) {
      const fromVariable = !typedEnv && clean(process.env.NORBIX_ENV) === clean(flags.env)
      return {env: clean(flags.env), envSource: fromVariable ? 'NORBIX_ENV' : '--env'}
    }

    if (clean(saved.profile)) return {env: clean(saved.profile), envSource: `profile [${saved.profileName ?? 'default'}]`}
    if (clean(saved.session)) return {env: clean(saved.session), envSource: 'saved by norbix env use'}
    if (clean(saved.legacy)) return {env: clean(saved.legacy), envSource: 'old config.json'}
    return {envSource: 'none'}
  }

  /** The context of the last client built — `catch` uses it to drop a stale env list. */
  private lastCtx?: ResolvedContext

  /** Drop the cached environment list of the project (env commands, env errors). */
  protected forgetEnvs(ctx: ResolvedContext | undefined = this.lastCtx): void {
    if (ctx?.projectId) forgetProjectEnvs(ctx.hubKey, ctx.projectId)
  }

  /** Remember a freshly read environment list of the project (`env list`). */
  protected rememberEnvs(ctx: ResolvedContext, response: unknown): void {
    const envs = envsOf(response)
    if (ctx.projectId && envs) saveProjectEnvs(ctx.hubKey, ctx.projectId, envs, Date.now(), promotionOrderOf(response))
  }

  /** The env rule ran once in this process (one check per command). */
  private envChecked?: Promise<void>

  /**
   * The env rule (src/lib/env-rule.ts) for a project-scoped call: read the
   * project's environments (cache, else the Hub — through the same client),
   * refuse when there are several and none is named, print a saved env on
   * stderr. A dry run sends nothing, so it uses the cache only.
   */
  private checkProjectEnv(ctx: ResolvedContext, client: () => Norbix, dryRun: boolean): Promise<void> {
    this.envChecked ??= (async () => {
      if (!ctx.projectId) return
      let envs = cachedProjectEnvs(ctx.hubKey, ctx.projectId)
      let order = envs ? cachedPromotionOrder(ctx.hubKey, ctx.projectId) : undefined
      if (!envs && !dryRun) {
        try {
          const answer = await client().hub.environments.list()
          envs = envsOf(answer)
          order = promotionOrderOf(answer)
          if (envs) saveProjectEnvs(ctx.hubKey, ctx.projectId, envs, Date.now(), order)
        } catch (error) {
          // The sign-in ended, the Hub is down: let the command itself report it.
          const raw = (error as {raw?: unknown}).raw
          if (error instanceof CliError || raw instanceof CliError) throw error
          envs = undefined
        }
      }

      const verdict = checkEnv(dryRun && !envs ? ['PROD'] : envs, {env: ctx.env, source: ctx.envSource})
      if (verdict.notice) process.stderr.write(verdict.notice + '\n')
      this.promotionHintLine = this.promotionHintFor(ctx.env, envs, order)
    })()
    return this.envChecked
  }

  /** The promotion hint of this run (a content write into an env with a lower one), printed once after the call. */
  private promotionHintLine?: string

  /**
   * "PROD is promoted from TEST — make the change in TEST and run `norbix env
   * promote --from TEST --to PROD`" for a command that writes promoted content
   * (src/lib/promotion.ts) into an env that has a lower one; else undefined.
   */
  private promotionHintFor(env: string | undefined, envs: string[] | undefined, order: string[] | undefined): string | undefined {
    if (!this.id || !PROMOTED_CONTENT_COMMANDS.has(this.id) || !envs || envs.length < 2) return undefined
    const target = (env ?? 'PROD').toUpperCase()
    const lower = lowerEnvOf(target, order, envs)
    return lower ? promotionHint(target, lower) : undefined
  }

  /** Print the promotion hint on stderr (stdout stays one JSON document), once. */
  private printPromotionHint(): void {
    if (!this.promotionHintLine) return
    process.stderr.write(`Note: ${this.promotionHintLine}\n`)
    this.promotionHintLine = undefined
  }

  /** One warning per deprecated setting and run, on stderr (stdout stays one JSON document). */
  private warnDeprecated(names: string[], origin: string): void {
    for (const name of names) {
      if (this.warned.has(name)) continue
      this.warned.add(name)
      const host = new URL(origin).host
      process.stderr.write(
        `Warning: ${name} is deprecated and will stop working in the next release. ` +
          `Use the host instead: \`host = ${host}\` in the profile (norbix config set host ${host}), --host or NORBIX_HOST.\n`,
      )
    }
  }

  private hubEndpoints = new Map<string, Promise<HubEndpoint>>()
  private refresher?: SessionRefresher
  /** The context the refresher was made for — the agent-context refresh after a renewal reuses it. */
  private refresherCtx?: ResolvedContext

  /** The Hub base + version for calls the CLI makes without the SDK (sign-in, refresh, revoke). */
  protected hubEndpoint(ctx: ResolvedContext): Promise<HubEndpoint> {
    const key = `${ctx.authHubUrl}|${ctx.hubVersion ?? ''}|${ctx.session?.hubVersion ?? ''}`
    let hub = this.hubEndpoints.get(key)
    if (!hub) {
      hub = resolveHubEndpoint(ctx.authHubUrl, {explicit: ctx.hubVersion, stored: ctx.session?.hubVersion})
      this.hubEndpoints.set(key, hub)
    }

    return hub
  }

  /** One refresher per run, when the session in use can refresh its token. */
  protected sessionRefresher(ctx: ResolvedContext): SessionRefresher | undefined {
    if (ctx.authSource !== 'session' || !isSessionRefreshable(ctx.session)) return undefined
    const session = ctx.session
    this.refresherCtx ??= ctx
    this.refresher ??= new SessionRefresher(
      session,
      () => (session.hubUrl ? resolveHubEndpoint(session.hubUrl, {stored: session.hubVersion}) : this.hubEndpoint(ctx)),
      {sessionKey: ctx.sessionKey},
    )
    return this.refresher
  }

  /**
   * The AI project-context request (Hub `account/ai/context`) for this
   * context: an account-level call, so on norbix.ai without a region it goes
   * to the account Hub. Undefined without credentials.
   */
  protected async agentContextRequest(
    ctx: ResolvedContext,
    projectId?: string,
  ): Promise<Omit<ContextRequest, 'format' | 'knownVersion'> | undefined> {
    const token = ctx.bearerToken ?? ctx.apiKey
    if (!token) return undefined
    const hub = await this.hubEndpoint(ctx)
    const accountHub = ctx.usesDefaultEndpoints && !ctx.region
    return {
      hubBase: accountHub ? ctx.authHubUrl : ctx.hubUrl,
      hubVersion: hub.version,
      token,
      accountId: ctx.accountId,
      projectId,
      region: ctx.region,
    }
  }

  /**
   * After a run that renewed the browser sign-in: bring the agent-context
   * copy in this folder (`.norbix-ai/context.md`, written by `norbix ai
   * context --write` or `norbix login`) up to date, when there is one and its
   * version changed. Silent, and never changes the command's outcome.
   */
  protected async finally(error: Error | undefined): Promise<unknown> {
    if (!error && this.refresher?.renewed && this.refresherCtx && existsSync(join(process.cwd(), CONTEXT_MD))) {
      try {
        const base = await this.agentContextRequest({...this.refresherCtx, bearerToken: this.refresher.token})
        if (base) await syncContext(process.cwd(), base, {onlyIfPresent: true})
      } catch {
        // best effort by contract
      }
    }

    return super.finally(error)
  }

  /**
   * `resolveContext` for commands that call `fetch` themselves: the session
   * token is refreshed first when it is about to expire. A dry run sends
   * nothing, so it refreshes nothing.
   */
  protected async freshContext(flags: GlobalFlags): Promise<ResolvedContext> {
    const ctx = this.resolveContext(flags)
    const refresher = flags['dry-run'] ? undefined : this.sessionRefresher(ctx)
    return refresher ? {...ctx, bearerToken: await refresher.ensureFresh()} : ctx
  }

  /**
   * Rule: with the default *.norbix.ai endpoints a region is REQUIRED (the
   * real endpoint is <region>.api.norbix.ai). With custom endpoints
   * (localhost, custom domain) a region is optional.
   */
  protected assertEndpoints(ctx: ResolvedContext): void {
    if (ctx.usesDefaultEndpoints && !ctx.region) {
      throw usageError(
        'Region is required when using the default norbix.ai endpoints.',
        'Pass --region <code> (e.g. nb-eu-germany), or save it: norbix config set region <code> [--profile <name>]. ' +
          'For a custom Hub address, pass --host <your dashboard or Hub address>.',
        'norbix config --help',
      )
    }
  }

  /**
   * Build an SDK client from the resolved context. Errors politely when auth is missing.
   *
   * `requireAuth: false` — the call may go out without a login (a signed link is the key);
   * a login, when there is one, is still used.
   * `requireProject: false` — the call does not need a project (a signed link carries it).
   * The SDK constructor still demands a projectId, so a placeholder is passed and the
   * project headers are taken off the wire again: the gateway never sees a fake project.
   *
   * With `--dry-run` the client is real up to the socket: auth, region and
   * project are resolved exactly as for a live call, the SDK builds the
   * request, and a middleware stops it just before `fetch`. `catch` then
   * prints the request and exits 0.
   */
  protected client(
    flags: GlobalFlags,
    opts: {requireAuth?: boolean; requireProject?: boolean; account?: boolean} = {},
  ): Norbix {
    const ctx = this.resolveContext(flags)
    this.lastCtx = ctx
    const noProject = !ctx.projectId && opts.requireProject === false
    // No project first: on norbix.ai the region comes from the project, so
    // "Region is required" would hide the real cause (and its project list).
    if (!ctx.projectId && !noProject) throw new NoProjectError(flags)
    // An account-level call (Hub account/*) needs no region: with none set on
    // norbix.ai it goes to the account Hub (hub.norbix.ai), not a regional one.
    const accountHub = opts.account === true && ctx.usesDefaultEndpoints && !ctx.region
    if (!accountHub) this.assertEndpoints(ctx)

    if (opts.requireAuth !== false && !ctx.apiKey && !ctx.bearerToken) {
      throw new CliError({
        exit: EXIT.AUTH,
        code: 'UNAUTHENTICATED',
        message: 'Not authenticated.',
        hint: 'Run `norbix login` (browser/user session) or `norbix configure` (API key profile), pass --api-key, or set NORBIX_API_KEY.',
        docs: 'norbix login --help',
      })
    }

    // The last middleware runs first: a dry run stops before any refresh,
    // and the env rule runs before both (a dry run must fail like the real call).
    const middleware: NorbixMiddleware[] = noProject ? [dropProjectHeaders] : []
    const refresher = this.sessionRefresher(ctx)
    if (refresher) middleware.push(sessionMiddleware(refresher))
    if (flags['dry-run']) middleware.push(dryRunMiddleware)
    if (!noProject && opts.account !== true) {
      middleware.push(async (call) => {
        if (!isEnvManagementCall(call.url)) await this.checkProjectEnv(ctx, () => client, Boolean(flags['dry-run']))
        const response = await call.next()
        if (response.ok) this.printPromotionHint()
        return response
      })
    }

    // eslint-disable-next-line prefer-const -- the env-rule middleware above reads it later
    let client: Norbix
    client = new Norbix(
      {
        projectId: noProject ? NO_PROJECT_PLACEHOLDER : ctx.projectId,
        middleware,
        accountId: ctx.accountId,
        apiKey: ctx.apiKey,
        bearerToken: ctx.bearerToken,
        env: ctx.env,
        region: ctx.region,
        // Accept-Language is the gateway's only language input (cultureCode
        // and the norbix-language header are gone).
        ...(this.acceptLanguage(flags) ? {defaultHeaders: {'Accept-Language': this.acceptLanguage(flags)!}} : {}),
        // Always explicit: CLI defaults are api/hub.norbix.ai (the SDK's own
        // defaults still point at .dev — tracked as an SDK bug).
        baseUrl: {api: ctx.apiUrl, hub: accountHub ? ctx.authHubUrl : ctx.hubUrl},
        // Only when known (a /vN in the URL, NORBIX_HUB_VERSION, hub_version);
        // otherwise the SDK default, unchanged.
        ...(ctx.hubVersion ? {hubVersion: ctx.hubVersion} : {}),
        ...(ctx.apiVersion ? {apiVersion: ctx.apiVersion} : {}),
        // A dry run stops in the middleware; the SDK must not retry it.
        ...(flags['dry-run'] ? {retry: {maxRetries: 0}} : {}),
        // A 401 on a browser sign-in: refresh once and retry the call.
        ...(refresher && !flags['dry-run'] ? {refreshBearerToken: () => refresher.afterUnauthorized()} : {}),
      },
      // The CLI already resolved env vars itself — don't let the SDK re-read them.
      {envSource: {}},
    )

    return flags['dry-run'] ? this.recordingClient(client) : client
  }

  /**
   * The global `--language` (or NORBIX_LANGUAGE), sent as Accept-Language.
   * A few commands have their own `--language` that names the content
   * language of what they create (a campaign, a task); there the flag keeps
   * that meaning and is not sent as Accept-Language.
   */
  protected acceptLanguage(flags: GlobalFlags): string | undefined {
    const own = (this.constructor as {flags?: Record<string, unknown>}).flags?.language
    if (own && own !== BaseCommand.baseFlags.language) return undefined
    return flags.language || undefined
  }

  /** Wrap `client.api.*` / `client.hub.*` so a dry run knows which SDK method was called. */
  private recordingClient(client: Norbix): Norbix {
    const record = (target: 'api' | 'hub') =>
      new Proxy(client[target] as unknown as Record<string, unknown>, {
        get: (namespace, moduleName: string) => {
          const mod = namespace[moduleName]
          if (typeof mod !== 'object' || mod === null) return mod
          return new Proxy(mod as Record<string, unknown>, {
            get: (m, methodName: string) => {
              const fn = m[methodName]
              if (typeof fn !== 'function') return fn
              return (request: unknown = {}, ...rest: unknown[]) => {
                this.dryRunCall = {method: `${target}.${moduleName}.${methodName}`, request}
                return (fn as (...a: unknown[]) => unknown)(request, ...rest)
              }
            },
          })
        },
      })

    return new Proxy(client, {
      get: (c, prop: string | symbol) => {
        if (prop === 'api' || prop === 'hub') return record(prop)
        return (c as unknown as Record<string | symbol, unknown>)[prop]
      },
    })
  }

  /**
   * The account's projects (Hub `account/projects`) with their primary
   * region, or undefined when they cannot be read. An account-level call: on
   * norbix.ai it needs no region (see `client`, option `account`).
   */
  protected async accountProjects(flags: GlobalFlags): Promise<ProjectChoice[] | undefined> {
    try {
      const client = this.client({...flags, 'dry-run': false} as GlobalFlags, {requireProject: false, account: true})
      const res = await client.hub.account.getProjects({})
      return (res.list ?? [])
        .filter((p) => p.viewId)
        .map((p) => {
          const region = p.primaryRegion?.id
          return {
            id: p.viewId,
            name: p.name || p.uniqueName || undefined,
            ...(typeof region === 'string' && /^[a-z0-9-]+$/.test(region) ? {region} : {}),
          }
        })
    } catch {
      return undefined // no auth, Hub down: the caller keeps its plain message
    }
  }

  /**
   * No project set and the account has exactly one: save it into the
   * browser sign-in (the session), so every later command uses it. With an
   * API key nothing is saved (state 'one') — keys belong in a profile the
   * user edits. Several projects (or none) are returned for the caller to list.
   */
  protected async adoptOnlyProject(flags: GlobalFlags): Promise<ProjectAdoption> {
    const ctx = this.resolveContext(flags)
    if (ctx.projectId || flags['dry-run'] || (!ctx.apiKey && !ctx.bearerToken)) return {state: 'not checked', projects: []}
    const projects = await this.accountProjects(flags)
    if (!projects) return {state: 'not checked', projects: []}
    if (projects.length === 0) return {state: 'none', projects}
    if (projects.length > 1) return {state: 'several', projects}
    const [only] = projects
    // On norbix.ai every call needs the project's region: it is kept with the
    // project. A Hub on a custom address needs none, so nothing changes there.
    const region = ctx.usesDefaultEndpoints && !ctx.region ? only.region : undefined
    if (region) saveProjectRegion(ctx.hubKey, only.id, region)
    const session = ctx.authSource === 'session' ? readSession(ctx.sessionKey) : undefined
    if (!session) return {state: 'one', projects}
    writeSession(ctx.sessionKey, {...session, projectId: only.id, ...(region ? {region} : {})})
    return {state: 'saved', projects, projectId: only.id, ...(region ? {region} : {})}
  }

  /** "No project ID configured", with the account's projects in the hint (and the only one saved). */
  private async explainNoProject(error: NoProjectError): Promise<CliError> {
    const adoption = await this.adoptOnlyProject(error.flags)
    const choose = 'pass --project <id>, set NORBIX_PROJECT_ID, or save one: norbix config set project_id <id>'
    if (adoption.state === 'not checked') {
      // No usable sign-in because none is for "no project": several projects
      // are signed in on this Hub, and the command did not say which.
      const ctx = this.resolveContext(error.flags)
      const signedIn = hubSessions(ctx.hubKey, ctx.profileName).filter((s) => s.projectId)
      if (ctx.authSource !== 'none' || signedIn.length < 2) return error
      const hint =
        `You are signed in to ${signedIn.length} projects on ${new URL(ctx.host).host} — ${choose}:\n` +
        signedIn.map((s) => `  ${s.projectId}`).join('\n')
      return new CliError({exit: error.exit, code: error.code, message: error.message, hint, docs: error.docs})
    }

    const hint =
      adoption.state === 'saved'
        ? `Your account has one project, ${projectLabel(adoption.projects[0])}; it is now saved to your sign-in. Run the command again.`
        : adoption.state === 'one'
          ? `Your account has one project, ${projectLabel(adoption.projects[0])}: pass --project ${adoption.projects[0].id}, or save it: norbix config set project_id ${adoption.projects[0].id}.`
          : adoption.state === 'none'
          ? 'Your account has no projects yet. Create one in the dashboard, then run the command again.'
            : `Your account has ${adoption.projects.length} projects — ${choose}:\n${projectLines(adoption.projects)}`
    return new CliError({exit: error.exit, code: error.code, message: error.message, hint, docs: error.docs})
  }

  /** Pretty-print a result unless --json is active (oclif prints the return value then). */
  protected print(data: unknown): void {
    if (!this.jsonEnabled()) {
      this.log(typeof data === 'string' ? data : JSON.stringify(data, null, 2))
    }
  }

  /** Plain JSON on stdout: no theme, no ANSI codes, one document. */
  protected logJson(json: unknown): void {
    ux.stdout(JSON.stringify(json, null, 2))
  }

  /**
   * Every failure ends here and becomes the one error envelope
   * (docs/agent-contract.md): `{"error": {...}}` on stdout with --json,
   * `Error: ... / Hint: ...` on stderr otherwise. The exit code is the same
   * in both modes. A dry run is "caught" here too: it is the middleware
   * stopping the request, and exits 0.
   */
  protected async catch(error: Error & {exitCode?: number}): Promise<unknown> {
    // The SDK wraps whatever its middleware throws into a network error, so
    // the dry-run stop arrives as `raw` of that wrapper.
    const stop = error instanceof DryRunStop ? error : dryRunStopOf(error)
    if (stop) {
      const report: DryRunReport = {
        dryRun: true,
        method: this.dryRunCall?.method ?? 'unknown',
        request: maskPasswords(this.dryRunCall?.request ?? {}),
        http: {...stop.http, ...(stop.http.body === undefined ? {} : {body: maskPasswords(stop.http.body)})},
        ...(this.dryRunValidation ? {validation: this.dryRunValidation} : {}),
      }
      if (this.jsonEnabled()) this.logJson(report)
      else this.printDryRun(report)
      this.printPromotionHint()
      // The Hub said the input is wrong: the report is printed, the exit code says "would fail" (6).
      if (this.dryRunValidation?.valid === false) {
        const invalid = new Error('dry run: the Hub rejected the input') as Error & {oclif?: {exit?: number}; skipOclifErrorHandling?: boolean}
        invalid.oclif = {exit: EXIT.VALIDATION}
        invalid.skipOclifErrorHandling = true
        throw invalid
      }

      return report
    }

    // `this.exit(n)` — already decided, nothing to print.
    if ((error as {code?: string}).code === 'EEXIT') throw error

    // A CLI error raised inside the SDK's middleware (an ended sign-in)
    // arrives wrapped as a network error: report the CLI error itself.
    const raw = (error as {raw?: unknown}).raw
    const reported = error instanceof NoProjectError ? await this.explainNoProject(error) : raw instanceof CliError ? raw : error
    const envelope = toEnvelope(reported, {command: this.commandName})
    // The project lost (or never had) that environment: read its list again next time.
    if (envelope.code === ENV_NOT_FOUND_CODE) this.forgetEnvs()
    // A Hub that cannot be reached may have moved: discover it again next time.
    if (envelope.exit === EXIT.NETWORK) for (const origin of this.hostInfos.keys()) forgetHost(origin)
    if (this.jsonEnabled()) {
      this.logJson({error: envelope})
    } else {
      process.stderr.write(formatErrorText(envelope) + '\n')
    }

    // Rethrow the original error with the exit code attached: oclif's
    // handler then exits with it and prints nothing more (the envelope was
    // the output), and a test still sees the real error.
    const marked = error as Error & {oclif?: {exit?: number}; skipOclifErrorHandling?: boolean}
    marked.oclif = {...marked.oclif, exit: envelope.exit}
    marked.skipOclifErrorHandling = true
    throw marked
  }
}

/** The gateway's "environment does not exist on this project" error. */
const ENV_NOT_FOUND_CODE = 'CM-ERRORS-ENVIRONMENTS-001'

/**
 * The project's environment list and environment management (list, create,
 * delete, rank, promote) are not checked by the env rule: they are how the
 * caller learns and changes which environments exist.
 */
export function isEnvManagementCall(url: string): boolean {
  try {
    return /\/account\/projects\/environments(\/|$)/.test(new URL(url).pathname)
  } catch {
    return false
  }
}

/** `Finlo (66b2…)`, or the id alone. */
export function projectLabel(p: ProjectChoice): string {
  return p.name ? `${p.name} (${p.id})` : p.id
}

/** One indented `id  name` line per project. */
export function projectLines(projects: ProjectChoice[]): string {
  return projects.map((p) => `  ${p.id}${p.name ? `  ${p.name}` : ''}`).join('\n')
}

/** The origin of a full URL (deprecated settings are not checked for https). */
function originOf(url: string): string {
  try {
    return new URL(url).origin
  } catch {
    throw usageError(`"${url}" is not a URL.`, 'Set the host instead: norbix config set host <host>.', 'norbix config --help')
  }
}

/** Two hosts lead to the same Hub: equal, or known (cached) to share one. */
function sameHub(a: string, b: string): boolean {
  if (a === b) return true
  const ha = cachedHost(a)?.hubKey
  return ha !== undefined && ha === cachedHost(b)?.hubKey
}

function dryRunStopOf(error: unknown): DryRunStop | undefined {
  const raw = (error as {raw?: unknown} | undefined)?.raw
  return raw instanceof DryRunStop ? raw : undefined
}

/** Sends the session's current token, refreshed first when it is about to expire. */
function sessionMiddleware(refresher: SessionRefresher): NorbixMiddleware {
  return async (ctx) => {
    const headers = new Headers(ctx.init.headers)
    if (headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${await refresher.ensureFresh()}`)
      ctx.init.headers = headers
    }

    return ctx.next()
  }
}

/**
 * Body keys a dry run never prints: what a user types as a password, imported
 * password hashes, a database connection string (it carries the password) and
 * a provider API key (the Composio key of a code integration or of an Enable).
 */
const PASSWORD_KEYS = new Set(['password', 'newPassword', 'currentPassword', 'passwordHash', 'passwordSalt', 'connectionString', 'apiKey', 'composioApiKey'])

/** A copy of `value` with every password-like key (at any depth) shown as `***`. */
export function maskPasswords(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((v) => maskPasswords(v))
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([k, v]) => [
      k,
      PASSWORD_KEYS.has(k) && typeof v === 'string' && v.length > 0 ? '***' : maskPasswords(v),
    ]),
  )
}

/** Stops the SDK just before `fetch` and hands the request back to `catch`. */
async function dryRunMiddleware(ctx: {url: string; init: RequestInit; next: () => Promise<Response>}): Promise<Response> {
  const headers: Record<string, string> = {}
  new Headers(ctx.init.headers).forEach((value, key) => {
    headers[key] = key.toLowerCase() === 'authorization' ? 'Bearer ***' : value
  })
  let body: unknown
  if (typeof ctx.init.body === 'string') {
    try {
      body = JSON.parse(ctx.init.body)
    } catch {
      body = ctx.init.body
    }
  }

  throw new DryRunStop({method: ctx.init.method ?? 'GET', url: ctx.url, headers, body})
}
