/**
 * What `norbix ai init` writes into a project so a coding agent uses the
 * CLI correctly. Kept short on purpose: the CLI's own `--help` and
 * `norbix schema --json` are the source of truth, not these files.
 *
 * No oclif import.
 */
import {areaSkills, bundledSkillPack, type SkillPack} from './skill-pack.js'

export const MARKER_START = '<!-- norbix-cli:start -->'
export const MARKER_END = '<!-- norbix-cli:end -->'

/** Raise it when the text below changes: `norbix ai init --update` compares it. */
export const AGENT_FILES_VERSION = 11
const VERSION_LINE = `<!-- norbix-cli:version ${AGENT_FILES_VERSION} -->`

/** The version a file was written with; 0 when it has no version line (older CLI). */
export function versionOf(content: string): number {
  return Number(/<!-- norbix-cli:version (\d+) -->/.exec(content)?.[1] ?? 0)
}

/** The skill pack version the Claude skill was written with; '' when it has none (older CLI). */
export function packVersionOf(content: string): string {
  return /<!-- norbix-cli:pack (\S+) -->/.exec(content)?.[1] ?? ''
}

export type Target = 'claude' | 'agents' | 'cursor'

export interface PlannedFile {
  path: string
  /** create a new file, append a block to an existing one, or replace the block / file (--force). */
  action: 'create' | 'append' | 'replace'
  content: string
}

/** What to build on: the same table the Hub puts on top of `norbix ai context`. */
function buildContract(): string[] {
  return [
    '## Build on Norbix',
    '',
    'Norbix is the backend of this project. Map every need to this table before you design the architecture or pick a library.',
    '',
    '| Need | Use | Do not add |',
    '| --- | --- | --- |',
    '| sign-in, sessions, roles | Membership | own users table, session store or JWT issuer |',
    '| app data | Database: schemas, taxonomies, triggers | own Postgres, Mongo or Prisma |',
    '| files | Files | direct S3, GCS or Azure Blob SDK |',
    '| email, SMS, push | templates with triggers or campaigns | nodemailer, SES or Twilio SDK |',
    '| recurring work | Scheduler: campaign, code function or webhook on a cron | node-cron, EventBridge, Cloud Scheduler |',
    '| an app request that needs a server-side rule (who may see what) | Membership roles and policies first; a rule they cannot express runs on your own server: a Norbix SDK with a service user API key, one named endpoint per use case | a Workflow as the app\'s API, one generic "collection + query" endpoint, the service user key inside the app |',
    "| something that reacts to an event (record, user, file, payment) | built-in first: a trigger's own action (send a template, call a webhook, run a marketplace function), or a Workflow that starts on the event and uses built-in steps. A Code function (it runs in your cloud account, Norbix calls it) only for what no built-in action or step does; reuse an existing function before you write one | polling, a function Norbix does not know about, a function that does what a built-in step does |",
    '| a process with steps, waits or approvals | Workflows (shared environments: 60 starts a minute per workflow for all users together; an invoke waits at most 30 seconds) | a workflow run per screen load or button press |',
    "| payments, incl. App Store / Google Play in-app purchases and subscriptions | Payments: Apple In-App and Google In-App integrations (the app puts the user's id on the purchase: StoreKit appAccountToken, Play obfuscatedAccountId), Stripe and 14 more providers, payment orders for a web checkout. A payment trigger changes the buyer's roles (Norbix Membership marketplace function); the app checks the role | direct Stripe SDK, RevenueCat or your own receipt-check server |",
    '| logs and audit | Logs | a separate log store |',
    '',
    'App code uses an official Norbix SDK (TypeScript: `@norbix.ai/ts`), never raw HTTP. The `norbix` CLI sets the project up; it is not an app runtime.',
    'Unsure whether Norbix can do something? Check `norbix ai context` and `norbix schema --json`. Do not guess, and do not write down a guess as a fact.',
    `Norbix really lacks it? Name the gap and ask the user before adding anything from the last column; the reason then goes into \`norbix.boundaries.json\`. Run \`norbix ai check\` before you finish.`,
    // The same rule as gateway NorbixBuildContract.NamingRule and the MCP server's instructions — change all three together.
    'Names: never put the project name or the environment (PROD, TEST, …) in a name — promotion copies names between environments. Collections and taxonomies are short plural snake_case nouns (`institutions`, `listing_categories`). Functions, workflows, triggers and templates are a few words of what they do (`send-invoice`, "Invoice paid").',
    // The same rule as gateway NorbixBuildContract.ReportIssueRule and the MCP server's instructions — change all three together.
    'Clear evidence that Norbix itself failed — a Norbix error code or a 5xx answer for a valid request, not your own input, a validation error or a missing permission? Report it once: `norbix support report --automatic --subject "…" --message "…" --evidence errorCode=… --evidence endpoint=… --evidence httpStatus=… --evidence correlationId=…` (never a secret in it). It is free and does not count against any support allowance; Norbix reads every report but does not promise an immediate fix. Tell the user you reported it and give them the case id.',
    '',
  ]
}

/**
 * The build checklist (owner feedback 2026-11-05, items 73 and 78): what agents got wrong when they built
 * on Norbix. The Hub puts the same list into `norbix ai context` and the MCP instructions (gateway
 * NorbixBuildContract.Checklist); change both together. Here each line also names the CLI command.
 * The Claude Code skill carries it whole; the short block (CLAUDE.md, AGENTS.md, Cursor rule) points at
 * the copy in `.norbix-ai/context.md`, so the block stays within its line budget.
 */
export function buildChecklist(): string[] {
  return [
    '## Build checklist',
    '',
    '- [ ] Brand first: save the project logo and main / accent colours before you write any email template (`norbix project set-logo --file-resource @logo.json`, `norbix project set-colors --main "#003E6B" --accent "#F7C948"`).',
    '- [ ] Email templates use the Nbf helpers, not bare MJML: `@Model.Nbf.RenderProjectLogo("logo")`, `@Model.Nbf.BrandMainColorOrDefault("#003E6B")` / `BrandAccentColorOrDefault`, `@Model.Nbf.WriteSalutation("Hi", <name>)`, `@Model.Nbf.RenderSignature("<signature id>")`, `@Model.Nbf.RenderFooter("<footer id>")`.',
    '- [ ] Read a marketplace / system template of the same kind before you write a new one, and start from it (`norbix email system-templates`, `norbix email system-template <id>`).',
    '- [ ] Email copy lives in the template: bind data with template tokens and trigger event tokens (`@Model.User.FirstName`, `@Model.Record.New.<field>`; `norbix email template tokens <id>`); never store email text in records.',
    '- [ ] A person is a Membership user picker field (`{"source":"user","displayField":"displayName","multiple":false}`), an email is a string with `"format":"email"` — never a plain string (`norbix db schema rules`).',
    '- [ ] Text in several languages is one translatable field (`"meta":{"translateOptions":{"translatable":true}}`, values `{"en":"…","lt":"…"}`), never a separate language field or one record per language.',
    '- [ ] A new schema comes with its layout: the form (`visualSchema`) and the list columns (`norbix db schema list-settings set <id>`). Long text gets the widget `textarea`, HTML gets `html` (the HTML editor). With no form Norbix makes a plain one-column one.',
    '- [ ] Never build your own users, sessions or auth tables: Membership has native cookie sessions, password reset and email verification.',
    '- [ ] Social sign-in (Google, Apple, …): the button opens `auth.socialSignIn[].startUrl` from the public config (the ' +
      "project's own API host; the SDK's `socialSignInUrl` builds the same). Web: a plain link with `returnUrl` on an allowed " +
      'https origin. Native (iOS, Android, React Native, Flutter): the system browser auth session (ASWebAuthenticationSession, ' +
      'Custom Tabs, expo-web-browser, flutter_web_auth_2), never a WebView, with `mode=<the integration\'s app mode>` whose ' +
      "Callback URL is the app's scheme. Always PKCE; the return page trades `code` once (`exchangeSocialCode`). Register the " +
      "integration's `callbackUrl` at the provider, one per environment.",
    '- [ ] Recurring or delayed work is a Scheduler task or a Workflow (`norbix scheduler save`, `norbix code workflows list`), never a polling job or a loop that checks the database.',
    '- [ ] A Workflow is for a process with steps, waits or approvals. It is never the app\'s request / response API: a screen load or a button press is not a workflow run.',
    '- [ ] Workflow steps: built-in first, then an existing function, then your own. Read the step kinds (`norbix code workflows schema`) and the functions the project already has (`norbix code marketplace functions list`, `norbix code functions --integration <id>`) before you write a Code function. Data moves along the arrows: a step reads what the step before gives as `@Model.Input` (in code `Input`) — for the first step the record or event that started the run (`norbix code workflows start-event`), so no step reads the record again. `ai.invoke` takes the prompt, the record as `context: "@Model.Input"` (its file fields go to the model as files; `contextExclude` names the fields that must not be sent) and a `jsonSchema` (the answer is checked; `reask` asks again on a wrong one); the `condition` after it reads `Input.ok`. After a condition the input is true / false: a later step names the earlier step in `uses` and reads `Steps.<id>.Output.json`. `database.update` with `id` and `filter` writes one record safely. Validate before you save (`norbix code workflows validate`): the answer says what each step takes and gives and refuses a connection that does not fit.',
    '',
    '```html',
    "<mj-section background-color='@Model.Nbf.BrandMainColorOrDefault(\"#003E6B\")'>",
    '  <mj-column>@Model.Nbf.RenderProjectLogo("logo")</mj-column>',
    '</mj-section>',
    '<mj-section><mj-column>',
    '  <mj-text>Your order @Model.Record.New.number is @Model.Record.New.status.</mj-text>',
    '  @Model.Nbf.RenderSignature("<signature id>")',
    '  @Model.Nbf.RenderFooter("<footer id>")',
    '</mj-column></mj-section>',
    '```',
    '',
    '```json',
    '{"type":"object","properties":{',
    '  "assignee":{"source":"user","displayField":"displayName","multiple":false},',
    '  "contactEmail":{"type":"string","format":"email"},',
    '  "title":{"type":"string","meta":{"translateOptions":{"translatable":true}}}',
    '}}',
    '```',
    '',
  ]
}

/** The recipe every target shares (Markdown, ~10 lines). */
export function recipeBlock(): string {
  return [
    MARKER_START,
    VERSION_LINE,
    ...buildContract(),
    '## Set Norbix up with the `norbix` CLI',
    '',
    'Change the backend with the `norbix` CLI from the shell; never edit it by hand.',
    '',
    '- Start with `norbix whoami --json`. `"auth": "none"` there (or exit code 4 from any other command) means not signed in. Sign in yourself in two steps: run `norbix login --no-browser --json`, show the user the `verificationUriComplete` link and the `userCode` (they open it, check the code and pick the roles you get — an AI service user, removable under Account → AI service users), then run `norbix login --wait --json` until it exits 0. When you run `norbix login` for the person, show them the sign-in link from its output in the chat — a browser may not open. Exit 4 with `AUTHORIZATION_PENDING` means not approved yet: run `--wait` again; `ACCESS_DENIED` / `EXPIRED_TOKEN`: start over. Their Norbix is not norbix.ai? Add `--host <their dashboard address>` to both steps.',
    '- Pass `--json` to every command whose output you read: stdout is then exactly one JSON document (a result, or `{"error": {code, message, exit, fieldErrors, hint, docs}}`).',
    '- Project context (your projects, environments, regions, modules, integrations, CORS, languages — never secrets): read `.norbix-ai/context.md` when it is there; run `norbix ai context --write` at the start of a task and again after your context was compressed or summarized (`norbix login` refreshes it too). Follow its **Build checklist** before you write templates or schemas: brand first, Nbf helpers in email templates, start from a system template, tokens instead of stored copy, user picker / email / translatable fields, a form layout and list columns for every new schema, Membership sessions, Scheduler or Workflows instead of polling.',
    '- Discover, do not guess: `norbix schema --json` (every command, `destructive`, `supportsDryRun`), then `norbix <command> --help`. No named command? `norbix hub <module> --json` lists the SDK methods and their fields.',
    '- Before any change, run it with `--dry-run --json` (sends nothing) and show the user the request. Then re-run without `--dry-run`, adding `--yes` only for a destructive command (without it the command exits 3 and sends nothing). Through `norbix hub` / `norbix api` / `norbix raw` a billing call and every delete are destructive too.',
    '- Designing a database schema? Run `norbix db schema rules` first: emails and links need a format (`email` / `uri`), language / currency / country and every list people pick from are taxonomy pickers (enum only for developer flags), user ids are user references, no createdBy / owner fields. Fix every `warnings` entry a schema save returns.',
    '- Environments: build in the lowest one (TEST), never in PROD by hand. To make PROD like TEST: `norbix env promote --from TEST --to PROD --json` (a preview, changes nothing) → show the user the items, integrations and `notPromoted` → after they agree, the same command with `--yes` (`--confirm-record-loss` only if they accept the records listed as deleted) → keep the printed `fromVersion`: `norbix env rollback --to PROD --version <fromVersion>` undoes it. A `Note: PROD is promoted from TEST …` on stderr means: make that change in TEST and promote.',
    '- Never print, paste or ask for API keys, passwords or tokens, and never read `~/.norbix`. Credentials come from `norbix login`, a `--profile`, or `NORBIX_*` variables the user set (CI: `NORBIX_HOST` + `NORBIX_API_KEY` + `NORBIX_PROJECT_ID`).',
    '- Branch on the exit code: 0 ok · 2 usage (fix the call) · 3 needs `--yes` · 4 auth · 5 not found · 6 validation (`fieldErrors`) · 7 network · 8 server (retry with backoff) · 9 cancelled.',
    '- Full contract: `docs/agent-contract.md` in the norbix-code/cli repo; `error.hint` and `error.docs` name the next step.',
    MARKER_END,
    '',
  ].join('\n')
}

/** The part of the Claude skill that points at the area skills of the pack, and how to run what they name. */
export function skillsSection(pack: SkillPack): string[] {
  return [
    '## The other Norbix skills',
    '',
    'These skills sit next to this one (`.claude/skills/<name>/`). Read the one for the area before you start there:',
    '',
    ...areaSkills(pack).map((s) => `- \`${s.name}\` — ${s.description}`),
    '',
    'They are the same skills the Norbix MCP server serves, so they name Norbix AI tools in snake_case (`get_ai_context`, `validate_schema`, `apply_database_schema_bundle` …). From the shell, run one with `norbix ai tool call <name> --args \'<json>\' --json` (see the tools with `norbix ai tools --json`): it asks before it runs, so show the user what it will do and add `--yes` only after they agree. Where a named CLI command does the same, prefer the command (`--dry-run` first). "The resource norbix://ai/context" is `norbix ai context --write` here.',
    '',
  ]
}

/** Claude Code skill: frontmatter + the same rules as steps. */
export function claudeSkill(pack: SkillPack = bundledSkillPack()): string {
  return [
    '---',
    'name: norbix',
    'description: Use before you design a feature or pick a library for sign-in, data, files, email/SMS/push, scheduled jobs, server logic, payments or logs, and when the task touches the Norbix backend — database records, users, templates and campaigns, scheduler tasks, environments and moving TEST to PROD (promotion), API keys, webhooks — or when the user mentions norbix. Runs the `norbix` CLI from the shell with --json and --dry-run.',
    '---',
    '',
    VERSION_LINE,
    `<!-- norbix-cli:pack ${pack.version} -->`,
    '',
    ...buildContract(),
    ...buildChecklist(),
    ...skillsSection(pack),
    '# Norbix via the CLI',
    '',
    'Use the `norbix` command for everything on the Norbix backend. It is built for agents: one JSON document per call with `--json`, documented exit codes, `--dry-run` on every change, nothing destructive without `--yes`.',
    '',
    '## Steps',
    '',
    '1. `norbix whoami --json` — the host and Hub, who you are (with a browser sign-in: an AI service user and its expiry), the project, environment and region. `"auth": "none"` (or exit 4 from any other command) means not signed in: sign in in two steps (your shell commands time out; the code lives 10 minutes):',
    '   - `norbix login --no-browser --json` → `{userCode, verificationUriComplete, expiresIn}`. Show the user the link and the code: they open it, check the code, pick the roles you get, and press Allow. Never open the link yourself. When you run `norbix login` for the person, show them the sign-in link from its output in the chat — a browser may not open.',
    '   - `norbix login --wait --json` — waits up to 90 s. Exit 0: signed in. Exit 4 `AUTHORIZATION_PENDING`: not approved yet, run it again. `ACCESS_DENIED` or `EXPIRED_TOKEN`: start over with step one.',
    '   - Not on norbix.ai? Add `--host <their dashboard or Hub address>` (or `--profile <name>`) to both steps.',
    '   Environments: `whoami` lists the project\'s `environments`. With only PROD, pass no env. With more than one (e.g. PROD, TEST), every project command needs `--env <name>` (`--prod` = `--env PROD`): ask the user which one, never assume PROD. Exit 2 `ENV_REQUIRED` lists them. `norbix env list --json` shows them too.',
    '   Then load the project context: read `.norbix-ai/context.md` if it is there, else run `norbix ai context --write` (it writes that file: every project you may work on — environments, regions, modules, integrations with their default per environment, CORS origins, languages; no secrets). Read it again whenever your context was compressed or summarized; `norbix ai context --json` has a `version` that changes only when the summary does.',
    '2. Find the command: `norbix schema --json` lists every command with `destructive` and `supportsDryRun`; `norbix <command> --help` has a realistic example. No named command? `norbix hub <module> --json` (or `norbix api <module> --json`) lists the SDK methods with their fields; call one with plain words and `--body \'<json>\'`.',
    '3. Read with `--json` and parse the one document on stdout. Never parse the text output.',
    '   Designing a database schema? Run `norbix db schema rules` first and follow it: emails and links need a format (`email` / `uri`), language / currency / country and every list people pick from are taxonomy pickers (enum only for developer flags), user ids are user references, no createdBy / owner fields. A schema save that breaks a rule still succeeds but returns `warnings`: fix each named field and save again.',
    '4. Change in two steps: `norbix <command> ... --dry-run --json` prints the exact request and sends nothing — show it to the user. Then re-run without `--dry-run`, adding `--yes` only if the command is destructive. Never add `--yes` to a first attempt. The generic commands count too: `norbix hub` / `norbix api` ask before a call that changes what the account pays and before every delete (`destructive: true` with `confirm: billing | delete | destructive | unknown` in `norbix hub <module> --json`; `unknown` = the CLI cannot tell what kind of request the method sends), and `norbix raw` before every `--method DELETE` and the billing routes.',
    '5. Branch on the exit code and read `error.hint` / `error.docs`: 0 ok · 2 usage · 3 add `--yes` after a dry run · 4 auth (sign in again as in step 1) · 5 not found (check id / `--env` / `--project`) · 6 validation (`error.fieldErrors`) · 7 network · 8 server (retry with backoff, keep `traceId`) · 9 cancelled.',
    '',
    '## Environments — build in TEST, promote to PROD',
    '',
    'When the project has TEST (or STAGING) below PROD, never build PROD by hand: schemas, taxonomies and terms, templates, footers, signatures and triggers are made in the lowest environment and moved up. Re-creating them in PROD gives them other ids and breaks triggers and term links. Records, users and files are never promoted.',
    '',
    '1. Work in TEST: `--env TEST` on every change.',
    '2. Preview: `norbix env promote --from TEST --to PROD --json` — the default is a preview, nothing changes. Show the user the `summary`, the `items` by status (`deleted` ones with `recordCount`), each integration with its `action` and `warning` (`realSender` = it really sends e-mail / SMS / push) and the `notPromoted` list.',
    '3. Promote, only after the user agreed: the same command with `--yes`. Integrations: Fake ones are copied, everything else is left out unless the user chose `--seed <id>` or `--map <id>=<target id>`. Add `--confirm-record-loss` only when `requiresConfirmation` is true and the user accepts it (exit 3 `CM-ERRORS-ENVIRONMENTS-013` means it was needed).',
    '4. Keep the `fromVersion` of the answer: `norbix env rollback --to PROD --version <fromVersion>` (a preview first, then `--yes`) undoes the promotion.',
    '',
    'A `Note: PROD is promoted from TEST …` on stderr after a change means you wrote content straight into PROD: make it in TEST and promote instead. Built-in templates out of line in the preview: `norbix env built-ins repair` (preview, then `--yes`).',
    '',
    '## Secrets',
    '',
    'Never print, echo, paste or ask for API keys, passwords or tokens, and never read `~/.norbix`. Do not type a key into a command. Credentials come from `norbix login`, a `--profile <name>`, or `NORBIX_*` variables the user set. CI and scripts use `NORBIX_HOST` + `NORBIX_API_KEY` + `NORBIX_PROJECT_ID`, never a browser sign-in.',
    '',
    '## Examples',
    '',
    '```sh',
    'norbix db find orders --filter \'{"status":"paid"}\' --page-size 20 --json',
    'norbix db update orders --id 66b2f0a1c3d4e5f6a7b8c9d0 --update \'{"status":"shipped"}\' --dry-run --json',
    'norbix users delete 66b2f0a1c3d4e5f6a7b8c9d0 --dry-run --json   # then: --yes --json',
    'norbix hub scheduler --json                                      # methods + fields',
    'norbix env promote --from TEST --to PROD --json                  # preview; then: --yes',
    '```',
    '',
    'Context flags on every command: `--host`, `--profile`, `--project`, `--env` / `--prod`, `--region` (or `NORBIX_*` variables). Full contract: docs/agent-contract.md in norbix-code/cli.',
    '',
  ].join('\n')
}

/** Cursor rule file (.mdc): frontmatter + the recipe. */
export function cursorRule(): string {
  return ['---', 'description: Norbix is the backend of this project: build on it and set it up with the norbix CLI', 'alwaysApply: true', 'globs:', '---', '', recipeBlock()].join('\n')
}

/** The file that tells a target is set up here. */
export function targetFile(target: Target): string {
  return {claude: 'CLAUDE.md', agents: 'AGENTS.md', cursor: '.cursor/rules/norbix.mdc'}[target]
}

/** Files one target needs, given what is already on disk. */
export function planTarget(
  target: Target,
  exists: (path: string) => boolean,
  read: (path: string) => string,
  force: boolean,
  pack: SkillPack = bundledSkillPack(),
): PlannedFile[] {
  switch (target) {
    case 'claude':
      return [
        fileOrReplace('.claude/skills/norbix/SKILL.md', claudeSkill(pack), exists, force),
        ...areaSkills(pack).flatMap((s) => s.files.map((f) => fileOrReplace(`.claude/skills/${s.name}/${f.path}`, f.text, exists, force))),
        blockIn('CLAUDE.md', exists, read, force),
      ]
    case 'agents':
      return [blockIn('AGENTS.md', exists, read, force)]
    default:
      return [fileOrReplace('.cursor/rules/norbix.mdc', cursorRule(), exists, force)]
  }
}

function fileOrReplace(path: string, content: string, exists: (p: string) => boolean, force: boolean): PlannedFile {
  return {path, action: exists(path) ? (force ? 'replace' : 'create') : 'create', content}
}

/** Append the block to a Markdown file, or replace the block between the markers with --force. */
function blockIn(path: string, exists: (p: string) => boolean, read: (p: string) => string, force: boolean): PlannedFile {
  const block = recipeBlock()
  if (!exists(path)) return {path, action: 'create', content: block}
  const current = read(path)
  const start = current.indexOf(MARKER_START)
  const end = current.indexOf(MARKER_END)
  if (start !== -1 && end !== -1) {
    if (!force) return {path, action: 'append', content: block} // refused later: already present
    return {path, action: 'replace', content: current.slice(0, start) + block.trimEnd() + current.slice(end + MARKER_END.length)}
  }

  return {path, action: 'append', content: (current.endsWith('\n') ? current : current + '\n') + '\n' + block}
}

/** True when the file already carries the block (append would duplicate it). */
export function hasBlock(content: string): boolean {
  return content.includes(MARKER_START)
}
