# Norbix CLI

Manage your Norbix projects from the terminal. Built on top of the official
[`@norbix.ai/ts`](https://www.npmjs.com/package/@norbix.ai/ts) SDK, so every
command talks to the same API the SDK does.

Works on **macOS**, **Linux** and **Windows** (Node.js 22+).

## Install

```sh
npm install -g @norbix.ai/cli

# or run without installing:
npx @norbix.ai/cli --help
```

## Quick start

```sh
# 1. Sign in through the browser (the Norbix dashboard asks which roles the CLI gets)
norbix login                              # norbix.ai
norbix login --host cloud.example.com     # your own Norbix: just the dashboard address
# or, for CI and scripts, with an API key:
norbix login --api-key nbsu_... --project <projectId> --profile ci

# 2. Check everything is wired up
norbix whoami

# 3. Use it
norbix db find orders --filter '{"status":"paid"}' --page-size 20
norbix logs list --level Error
norbix scheduler list
```

## Commands

| Command | What it does |
| --- | --- |
| `norbix login` / `logout` / `whoami` | Authenticate and inspect the current context |
| `norbix config list/get/set/unset` | Read and change one profile in `~/.norbix/config` (`--profile`, default `[default]`) |
| `norbix db ...` | Database records (find/get/count/insert/update/replace/delete/aggregate/change-owner), schemas (create/update/publish/delete/versions/diff/rename, `db schema settings [set]`, `list-settings [set]`, `embed [set]`, `own-records`, and `db schema rules` — the design rules to read before writing one), saved aggregates (`db aggregates [get/save/test/delete]`), schema triggers, integrations (`db integration save/enable/disable/delete/test/default`, `db integrations flex-tiers`), taxonomies (`db taxonomies [tree]`, `db taxonomy save/delete`) and terms (`db term delete-many`, …), indexes, test-data seed — see [docs/database.md](docs/database.md) |
| `norbix files list/info/get-by-id/upload/download/sign/delete/publish/unpublish/max-upload-size` | Upload, download, manage and publish files; the biggest file the project accepts |
| `norbix files triggers` · `files trigger <id>` · `files trigger save/enable/disable/delete` | The files triggers (a file was stored or removed, optionally in one folder): list, show, save, turn on/off, delete — see [docs/triggers.md](docs/triggers.md) |
| `norbix files integrations` · `files integration <id>` · `files integration save/test/enable/disable/default/delete` | The storage places behind the files module (S3, Azure Blob, Google Cloud Storage, …): list, show, save (keyless or key), live probe (upload/read/list/delete), turn on/off, default, delete — see [docs/integrations.md](docs/integrations.md) |
| `norbix code integrations` · `code integration <id>` · `code integration save/test/confirm-delivery/enable/disable/delete` | The cloud-function accounts (AWS Lambda, Azure Functions, Google Cloud Functions, Sandbox, …) and the project's Composio key (from stdin or `COMPOSIO_API_KEY`, never an argument) — see [docs/integrations.md](docs/integrations.md) |
| `norbix logs integrations` · `logs integration <id>` · `logs integration save/test/enable/disable/delete` | Where copies of the log entries go (Datadog, CloudWatch, Azure Monitor, MongoDB, …); nothing is delivered until the last test passed — see [docs/integrations.md](docs/integrations.md) |
| `norbix membership triggers` · `membership trigger <id>` · `membership trigger save/enable/disable/delete` · `membership trigger event-values` | The membership triggers (a user registered, was invited, verified, updated, deleted, blocked, reactivated or created): list, show, save, turn on/off, delete; the values each event carries for token bindings — see [docs/triggers.md](docs/triggers.md) |
| `norbix membership integrations` · `membership integration <id>` · `membership integration save/enable/disable/delete` | The sign-in providers (Google, Apple, GitHub, Okta, …; no default: the app names the provider at sign-in) — see [docs/integrations.md](docs/integrations.md) |
| `norbix integrations keyless-setup <module> <cloud>` | Connect a cloud account without a stored key: prints the issuer, subject and audience the cloud must trust, whether keyless works (with the reason when not), the setup script and the names of the ready template files — CloudFormation / Bicep / Terraform (`files` / `email` / `code` on `aws` / `azure` / `google`, `logs` on `aws` / `azure`, `push` / `payments` on `google`, `database` on `atlas`; `--integration-id` for an existing one; `--template cloudformation\|bicep\|terraform` prints only that file, e.g. `> norbix-files.tf`) |
| `norbix integrations secrets <integrationId>` / `norbix integrations secrets remove <integrationId> <key…>` | Which secrets of an integration of any module are saved (KEY, SET yes/no, OPTIONAL yes/no — never a value); `remove` removes saved optional ones (asks first, `--yes`; a needed one is refused with `CM-ERRORS-SECRETS-012`). `--env` picks the environment |
| `norbix integrations connect providers/targets` · `payments integration connect start/complete/disconnect` | Quick connect (one-click OAuth) of a payments integration: which providers can, start (prints the page to open), the accounts offered, finish, disconnect — see [docs/integrations.md](docs/integrations.md) |
| `norbix support report/list/show/reply` (`report` and `reply` take `--attach <file>`, repeatable) · `support close <caseId> [--message]` · `support reopen <caseId> --message` · `support attach <caseId> <file…>` · `support attachments <caseId>` · `support download <caseId> <fileId> [--out]` · `support detach <caseId> <fileId>` | Support cases: report a Norbix problem, list and read your cases, reply, close a resolved case (confirm the fix) or reopen it within 30 days of closing; add screenshots to a case or a message (PNG or JPEG only, checked by the first bytes; at most 5 MB each, 5 per message, 25 per case — a log or JSON goes in the message text), list them, save one to disk, remove one you added |
| `norbix users list/get/register/invite/update/set-roles/block/unblock/delete` · `users preferences <id>` · `users preferences set` | Project logins (usr_…, Api host): list and filter, show, create one with no invitation (`register --email/--phone/--user-name/--guest/--service`, `--with-permissions` for the admin route; `--marketing-opt-in`: the person agreed to news and offers — leave it out and the person starts with marketing off; the password is never printed), invite, change the profile (reads it first), replace the roles, marketing preferences, block, delete |
| `norbix users contacts list/get/create/update/delete/merge` · `users contacts identities add/remove/promote/map` · `users contacts set-roles/consent/unsubscribe/clear-bounce/tag/ai-plan` | Project people (ct_…, the dashboard's Users screen): list and filter, show, add with no login, change, archive, merge; link, unlink and promote their logins; roles, marketing consent and tags, hard-bounce clear, the AI plan their roles give |
| `norbix users roles [id]` · `users roles create/update/delete` · `users policies [id]` · `users policies create/update/delete` | Project roles and policies (sets of permissions): list, show, create, change (`update` reads first; `--policy` / `--document` replace the whole list), delete |
| `norbix users api-keys <usr_id>` · `users api-keys issue/delete` | API keys of a project service user (`users register --service`): list, make one (the key is shown once), delete |
| `norbix users import <file>` · `users repair logins/roles` | Import users with their password hashes from another system; repair old logins and contact roles — a preview by default, `--yes` writes |
| `norbix membership settings authentication/authorization/password-complexity/passkey` (+ `set`) | Sign-in, registration, password and passkey settings: show and change; full-replacement saves read first and change only the flags you pass; `authentication set` takes only `--allow-usernames` (no logout URL). Membership is always on: `norbix module enable membership` answers that and sends nothing, and `module disable membership` is refused |
| `norbix membership settings email-bindings <e-mail>` (+ `set`) · `membership settings welcome-email set` | The tokens of a membership e-mail template (Auto / NeedsValue / NotAvailable) and their values; the welcome e-mail of the environment — see [docs/email.md](docs/email.md) |
| `norbix membership passkeys` | The passkeys of the signed-in project user (run with that user's token) |
| `norbix membership password reset request <email>` | Admin: send a test password-reset e-mail in `--env`; says whether a login was found, which integration sends it, which template and language the hub will use (or `fallback: <reason>`, e.g. `mjml-render-failed (401)`), the MJML renderer's state, and (from the hub's project-log entry) whether it went out, through which integration and template |
| `norbix membership settings email-verification set` | Turn e-mail verification of password sign-ups on / off: `--on`, `--expiration <min>`, `--template <tmpl_…>`, `--callback <https://your app page>`, `--require` / `--no-require` (block password sign-in until the e-mail is verified; needs `--callback`), `--off` |
| `norbix membership settings sign-in-code set` | Ask your users for an e-mailed 6-digit code after the password: `--on` / `--off`. A login with no e-mail address is not asked. Refused (`CM-ERRORS-MEMBERSHIP-USERS-060`) while an environment has no default e-mail provider |
| `norbix membership email-verification confirm <token>` | Confirm an e-mail address with the token from a verification link (public; as the app's page does) |
| `norbix membership email-verification resend <email>` | Send the verification link again (public; always answers OK) |
| `norbix env list/use/create/delete/rank/promote/rollback`, `norbix env built-ins repair` | Manage project environments (add one on your own MongoDB, move it on the promotion ladder) and move content TEST → PROD (see *Environments* below) |
| `norbix env admin-url set/clear/show` | The admin portal address one environment's reset / magic-link / invitation e-mails open (gateway N49); `norbix project --env <ENV>` shows it too, with its source |
| `norbix logs list/trail/get` | Read project logs, follow one correlation ID, show one entry |
| `norbix logs write` | Write your app's own lines (`--title …` or `--file entries.json`); prints `accepted: n`, on a 429 says how many seconds to wait |
| `norbix logs settings` / `settings set` / `clean` | Read and change log settings (only the flags you pass are sent); delete every stored entry (asks; `--yes` skips) |
| `norbix scheduler list/get/runs/save/save code/save workflow/enable/disable/delete` | Scheduler tasks — a cron that sends an email campaign, calls a cloud function or starts a workflow; the run history; every scheduler endpoint, see [docs/scheduler.md](docs/scheduler.md) |
| `norbix apikeys list/create/regenerate/revoke` | Account service-user API keys for the CLI, scripts, CI, SDKs and agents (a project service user's keys: `norbix users api-keys`) |
| `norbix webhooks show/secret/enable/disable/remove` | Inspect the webhook integration |
| `norbix email ...` | Email module, integrations, validation, footers, signatures, templates, campaigns, preview, click ids (`click-tracking`, `clicks import`) — every Email endpoint a developer calls, see [docs/email.md](docs/email.md) |
| `norbix push ...` | Push module, integrations, devices, templates, campaigns — every push endpoint, see [docs/push.md](docs/push.md) |
| `norbix sms ...` | SMS module, integrations, templates, campaigns — every SMS endpoint, see [docs/sms.md](docs/sms.md) |
| `norbix account profile/status/usage/costs/projects/team/regions/billing-portal/me` | Account-level info; `account costs` is the Current month costs page (plan, extra usage, clusters with their databases, add-ons, other regions); `account team` pages and filters, `account team member <usr_…>` shows one, `account me set-phone` saves the phone "Account users" SMS campaigns use, `account me email-preferences [set]` reads and turns your own Norbix e-mails on or off — see [docs/account.md](docs/account.md) |
| `norbix account bundles` · `account change-bundle` · `account clusters` · `account clusters upgrade <flexClusterId>` | The Managed Service bundles (project limit, monthly and annual price) and moving the account to another one; the account's Norbix-managed Atlas clusters and the upgrade of one a tier up (FLEX → M10 → M20 → M30 → M40, within the plan). `change-bundle` and `clusters upgrade` change what the account pays: they ask first (`--yes`, `--dry-run`) — see [docs/account.md](docs/account.md) |
| `norbix account discount check <code>` · `account discount apply <code>` | Discount codes for the Managed Service bundle: check what a code gives (changes nothing), or put it on the running subscription (asks first: `--yes`, `--dry-run`). A refused code exits 6 with `CM-ERRORS-ACCOUNT-027` and the reason in `error.context.reason` — see [docs/account.md](docs/account.md#discount-codes) |
| `norbix account trial availability [region]` · `account trial waitlist join [region] --consent` | Free Managed Service trial: whether one can start in a region now (region full, waiting list open, owner already listed, trial refused after checkout), and putting the account owner's email on the waiting list (Norbix emails an invitation link when a slot frees; refused without `--consent`) — see [docs/account.md](docs/account.md#free-trial-limits) |
| `norbix project ...` | One project's settings — create, wait-active, health, name, look, languages (and the template check), regions, CORS origins, admin portal, legal documents, what the public sees (brand, sign-in methods), AI chat, assistants, knowledge and end-user AI plans, see [docs/project.md](docs/project.md) |
| `norbix ai ...` | LLM and MCP server integrations, AI service users and their keys, the AI tool inventory (`ai tools`, `ai tool call`), see [docs/ai.md](docs/ai.md); the AI triggers (`ai triggers`, `ai trigger save/enable/disable/delete` — credits and quota events), see [docs/triggers.md](docs/triggers.md) |
| `norbix payments ...` | Payments module: provider integrations (Stripe, Apple In-App, Google In-App, Montonio, …), payment orders and checkout, the received-webhook log and the received webhooks as records (`webhook-runs`, `webhook-run`), payment and order triggers — every Payments endpoint a person calls, see [docs/payments.md](docs/payments.md) |
| `norbix trigger runs <type> <id>` · `trigger run <run>` · `trigger attention <type>` · `trigger definition <id>` · `trigger pre-execute-test` · `trigger identity-check` | A trigger's runs in any module (kept 30 days: the result, the reason, who it ran as, what it produced), the triggers that need attention, a trigger in the shape its save takes, a test of its pre-action code, a check of its execution identity — see [docs/triggers.md](docs/triggers.md) |
| `norbix identities list\|create` | The service users a trigger, a task or a workflow runs as; pass the id to `--execution-identity` |
| `norbix code functions/qualifiers/invoke/event-sample/runs` | Cloud functions (AWS Lambda, Azure Functions, Google Cloud Functions): list what a code integration may call, aliases and versions, call one by hand, a sample envelope for a local run, the last runs of a trigger or task — see [docs/code.md](docs/code.md) |
| `norbix code marketplace categories/discover/listings/install-workflow/connections/functions/runs` | Marketplace: the categories and the catalog size the host reports, discover what fits one need (email, crm, a vendor) over Norbix, MCP and Composio in three groups (ready, on a connection, not connected), browse listings (by source and tag too), install a workflow listing as a draft, enable a listing as a connection, validate it, sign in to an MCP connection (OAuth) and out again, list an MCP connection's tools, set who may use it (access matrix, a role's package, a custom policy), its secrets (replace, reveal) and shared token mappings, the listing's function catalog and the tokens a function reads, add functions (db.find, chat.postMessage, an MCP tool, …), call one by hand, the last runs of a function, trigger, task or an MCP connection's AI tool calls (`--details`: input, steps, answer when the project's logs are on) — see [docs/code.md](docs/code.md#norbix-code-marketplace) |
| `norbix code workflows ...` | Workflows — `schema`, `validate` / `save` a YAML or JSON definition, `publish`, `start-event` (the event that starts it), `test` (a run with a test record or user), `draft`, `versions`, `diff`, `invoke` (`--follow`), `runs`, `run` (a step table), `logs`, the `waiting` inbox, `resume` (by run id or by key), `resume-link` (check or use a signed link), `retry`, `cancel`, `enable` / `disable` one workflow (the switch of all workflows is `norbix module enable workflows`) — see [docs/code.md](docs/code.md#norbix-code-workflows) |
| `norbix integrations <module>` | List integrations of any module (the per-module `<module> integrations` commands do the same with paging) |
| `norbix module enable/disable <name>` | Turn a whole project module on or off (Membership and Database are always on: `enable` is a no-op and `disable` is refused for them); `workflows` is the switch of all workflows (on by default; the gateway refuses `disable`) |
| `norbix hub <module> <words...>` | Call ANY hub endpoint with plain words (see below) |
| `norbix api <module> <words...>` | Same for the data-plane API |
| `norbix raw <path>` | Low-level HTTP escape hatch (hub by default, `--api` for API); a `DELETE` and a billing route ask first (`--yes`, `--dry-run`) |
| `norbix schema [command]` | Describe every command as data (`--json`) — for scripts and agents |
| `norbix ai init` | Set up a project for Claude Code / Cursor / AGENTS.md agents |
| `norbix ai context` | Print what an agent needs: what to build on, your projects, modules, integrations |
| `norbix ai check` | Find what was added beside Norbix (for CI and agent hooks) |
| `norbix ai templates [words]` · `norbix ai template <id>` | Read the app templates (blog, CRM, HR …) before designing a new app — see [docs/ai.md](docs/ai.md) |
| `norbix ai schema-templates [words]` · `norbix ai schema-template <ids>` | Search and read the schema registry: reviewed collection shapes to build from |
| `norbix ai context` | The project context for an AI agent: your projects, environments, modules, integrations — no secrets |

### Plain-word access to every endpoint

`norbix hub` and `norbix api` resolve SDK methods from plain words — every
current and future SDK method is callable without waiting for a dedicated
command:

```sh
norbix hub                                     # list modules
norbix hub database                            # list database methods
norbix hub database aggregates get             # plural  = list
norbix hub database aggregate get maggr_123    # singular = one item
norbix hub membership role 66b2f0a1c3d4e5f6    # no verb + an id = get one (getRole)
norbix hub membership role                     # no verb, no id = the list (getRoles)
norbix hub database aggregates delete maggr_123 --schemaId sch_456
norbix hub scheduler tasks get --pageSize 100
norbix hub email templates get                 # email/sms/push route into notifications
```

The first positional value becomes `id`; `--field value` flags become request
fields, typed from the SDK's request type (`norbix hub <module> --help` lists
every method with its fields; `--json` returns them as data). Force a type
with `--field:str`, `--field:num`, `--field:bool` or `--field:json`, or pass
the whole request with `--body '<json>'`.

Three kinds of call ask for confirmation unless `--yes` — and exit 3 without
a terminal, sending nothing:

- a call that changes what the account pays: `changeManagedServiceBundle`,
  `upgradeFlexCluster`, `createStripeCheckoutSession`,
  `createAiCreditPackCheckout`;
- every delete: any endpoint sent with the HTTP verb `DELETE`, whatever its
  name (discard, cancel, revoke, forget, clear), plus `cleanLogs` and the
  passkey revokes (`revokeAccountPasskey`, `revokePasskey`), which delete
  with `POST`;
- a method whose first word is delete, remove, clean, stop, disable, block,
  regenerate or rotate;
- a method the CLI cannot classify (it does not know what kind of request
  the method sends). Today these are six sign-in, sign-out and log-write
  helpers of the SDK.

`norbix raw` follows the same rule on the HTTP request: every
`--method DELETE` asks, and so do the routes of the calls named above.
`norbix hub <module> --help` marks each method that asks, and `--json` has it
as `destructive: true` with `confirm: billing | delete | destructive`.

Preview, then apply — `--dry-run` prints the exact HTTP request, sends
nothing and never asks; `--yes` runs it:

```sh
norbix hub database schema draft discard 66b2f0a1c3d4e5f6a7b8c9d0 --dry-run   # the request, nothing sent
norbix hub database schema draft discard 66b2f0a1c3d4e5f6a7b8c9d0 --yes       # run it
norbix raw /v3/account/stripe/change-bundle --method POST --body '{"bundle":"Growth","billingPeriod":"Annual"}' --dry-run
norbix raw /v3/account/stripe/change-bundle --method POST --body '{"bundle":"Growth","billingPeriod":"Annual"}' --yes
```

Words without a verb that fit several methods (`membership role` fits
createRole, deleteRole and getRole) read: with an id the get of one item,
without one the list. A write or destructive verb is never picked unless you
type it; when no single read method fits, the CLI still stops and lists the
candidates.

`--dry-run` resolves auth, region and project and prints the request; it
sends nothing, so the server does not check the values. One exception:
`norbix hub database schema bundle apply --bundleJson '<IF json>' --dry-run`
also sends the bundle to the Hub's read-only schema check
(`account.validateSchema`, it writes nothing), prints the issues, and exits 6
when the bundle is invalid. A bundle given only as catalog `--entities` is
not checked.

`norbix schema --json` describes every command (args, flags, examples,
destructive, dry-run) for scripts and coding agents; `norbix autocomplete`
sets up shell tab-completion (bash/zsh).

Run `norbix <topic> --help` for flags and examples.

## Configuration: hosts, profiles and sessions

The CLI needs one address: the **host** — your Norbix dashboard or Hub
(`cloud.example.com`, `hub.example.com`), default `hub.norbix.ai`. It asks
the host where its Hub is (`/.well-known/norbix.json`) and the Hub for
everything else (`/echo`: the Api address, versions, regions, sign-in
URLs), and caches the answer for 24 hours in `~/.norbix/hosts`. Give it with
`--host`, `NORBIX_HOST`, or `host` in a profile. https is the default; plain
http only for localhost and `*.test` names — local development is
`--host localhost:5001`, a local Norbix stack `--host <item>.norbix.test:5001`.

**Language.** `--language lt` (or `NORBIX_LANGUAGE`, a weighted list such as
`"lt-LT, en;q=0.8"` works too) is sent as the standard `Accept-Language`
header on every call, `norbix raw` included — the gateway's only language
input. Without it the project's default language applies. Commands that
create content in a language (`email|sms|push campaign create`,
`scheduler save`, `email template attach`) keep their own `--language` for
that content.

**Profiles (AWS-style)** — one INI file at `~/.norbix/config`:

```ini
[default]                 # no host = hub.norbix.ai
project_id = ...

[finlo]
host = cloud.finlo.space
project_id = ...

[finlo-ci]
host = hub.finlo.space
api_key = nbsu_...
project_id = ...
```

```sh
norbix configure                      # writes the [default] profile
norbix configure --profile finlo      # a named profile
norbix login --profile run-a          # a new name: the browser sign-in creates [run-a] (host + project)
norbix db find orders --profile finlo
```

`configure` asks for the host (empty = hub.norbix.ai), a service-user API
key (empty = use the browser sign-in of that host), project ID, and optional
account ID, environment (empty = PROD) and region. Keys are spelled
`snake_case` in the file (`project_id`); `norbix config set` / `get` /
`unset` take that spelling or the camelCase one (`projectId`) and write the
`[default]` profile, or the one named with `--profile`:

```sh
norbix config set host cloud.example.com --profile example
norbix config set region nb-eu-germany --profile ci
norbix config get project_id
```

`api_url` / `hub_url` in a profile and `NORBIX_API_URL` / `NORBIX_HUB_URL`
still work in this release, with a warning on stderr; replace them with
`host` (`norbix config set host …` removes them). The old
`~/.config/norbix/config.json` is still read as a last fallback, never
written; `norbix config list` shows what is left in it.

**Sessions** — one browser sign-in per Hub **and project**, in
`~/.norbix/sessions/<hub>@<project>.json` (the Hub pins the sign-in to the
project it was asked for: `--project`, else the profile's `project_id`). A
sign-in made with no project lands in `~/.norbix/sessions/<hub>.json` and
serves any project. Several projects can be signed in at once on one Hub;
every terminal window, and every profile of that host without an
`api_key`, uses the sign-in of the project it is for — a `norbix login` for
project B never touches the sign-in for project A. `cloud.example.com` and
`hub.example.com` lead to the same Hub, so they share sign-ins.
`norbix login` prints which host, profile and project it signs in for
before anything opens. `norbix profiles` lists every sign-in with its
project; `norbix whoami` names the file in use. `norbix logout` removes
only the sign-in the command would use (`--host`, `--profile`, `--project`
pick it; else the `[default]` profile's); `norbix logout --all` removes
every one. Profiles are never touched by logout. After `norbix login --host h`
with no `[default]` profile yet, the CLI saves `host = h` there so plain
commands use the sign-in; an existing `[default]` for another host is left
alone and the CLI prints how to switch.

**Which credential wins:** `--api-key` / `NORBIX_API_KEY` → the profile's
`api_key` → the browser sign-in of the profile's host. A profile is used
only for its own host: `--host` for another Hub leaves `[default]` out, so a
key is never sent to another host. `norbix whoami` shows the host, Hub, Api,
profile and auth source that won, and checks them against the server.

**Project host** — a project's API calls go to the project's own host,
`pr-<32 hex>.api.<domain>` (the project id written as hex), so traffic is
counted per project. On norbix.ai always (its DNS record follows the project's
region). On your own Norbix when its Hub announces `apiUrlTemplate` in
`/v3/echo`. An address you set (`api_url`, `NORBIX_API_URL`) follows the same
rule when it is a norbix.ai address, a `{projectHostLabel}` template or a
project's host; any other address is used as given. `norbix whoami` shows the
address in use. If your network allows outgoing calls by host name, allow
`*.api.<domain>`.

**Region** — on norbix.ai Hub calls go to `<region>.hub.norbix.ai`. With no
region set, the CLI asks the Hub for the project's primary region once and
caches it; if the key or sign-in may not read the project, pass `--region`
(or `region` in the profile). On your own Norbix the Hub lists its regions,
and the region is optional.

### Signing in: `norbix login`

`norbix login` signs in through the browser (the OAuth device flow) to the
host's Hub — `--host`, `--profile`, or hub.norbix.ai:

1. The CLI first prints "Open this link to sign in:" with the full link on its
   own line (the one-time code, `BCDF-GHJK`, is already in it), then the code,
   and at once opens the Norbix dashboard on the sign-in page — no ENTER to
   press. Over SSH (on any system), on a machine without a desktop (a
   container), without a terminal, or with `--no-browser`, it does not open a
   browser: open the printed link on any device, and the CLI picks the
   sign-in up by itself.
2. In the dashboard you check the code, pick the roles the CLI gets — account
   roles and project roles, the same pickers as when an AI tool connects over
   OAuth — and press **Allow**. You can never give more than you have.
3. The CLI works as an **AI service user** named `Norbix CLI (<computer
   name>)` with exactly those roles. `norbix whoami` shows it. Signing in
   again from the same computer with the same roles reuses the same user.

The access token lasts one hour and is refreshed by itself; the refresh
token lasts 30 days from its last use. To end the sign-in, run
`norbix logout` (it also revokes the refresh token on the Hub) or remove the
user in the dashboard under **Account → AI service users**; the next
command then exits 4 and asks you to run `norbix login` again.

| Situation | What happens | Exit |
| --- | --- | --- |
| You press **Deny** | `Sign-in was denied in the browser.` (`ACCESS_DENIED`) | 4 |
| You press **Allow**, but the Hub refuses (e.g. the account email is not verified, the account is blocked or closed) | `Sign-in was refused: <the Hub's message>` (`ACCESS_DENIED`, `context.reason` in `--json`); for an unverified email the hint says: verify it in the dashboard (banner → Resend), then run `norbix login` again | 4 |
| Nobody approves within 10 minutes | `The sign-in code expired before it was approved.` (`EXPIRED_TOKEN`) | 4 |
| The Hub refuses the code (already used, unknown, the AI service user deleted) | The Hub's reason is shown (`INVALID_GRANT` / `INVALID_REQUEST`) | 4 |
| `login --wait` and nobody approved yet | `Not approved yet.`, then "Open this link to sign in:" with the full link on its own line — run it again (`AUTHORIZATION_PENDING`) | 4 |
| The sign-in was removed or ran out | The stored tokens are cleared (`SESSION_EXPIRED`) | 4 |
| No terminal, and no `--api-key` / `--no-browser` / `--wait` | Usage error that names `--no-browser` | 2 |
| The Hub is older than the browser sign-in | Usage error: sign in with `--api-key` | 2 |
| `--host cloud.example.com` serves its web page for `/.well-known/norbix.json` and has no Hub at `/v3` | `NOT_A_HUB`: discovery is not routed to the Hub (ingress rule missing, or the installation predates discovery) — use `--host hub.example.com` | 2 |

**Project after sign-in.** When the sign-in carries no project, the CLI reads
the account's projects: exactly one is saved into the sign-in and named;
with several, they are listed with how to choose one (`norbix config set
project_id <id>`, `--project <id>` or `NORBIX_PROJECT_ID`). A command that
needs a project and has none stops with `No project ID configured.` and the
account's projects in the hint; with one project and a browser sign-in, that
project is saved into the sign-in and the next run uses it (the failed run
is not repeated by itself, so nothing is sent twice). On norbix.ai the list
is read from the account Hub (`hub.norbix.ai`), so no `--region` is needed
for it, and the saved project keeps its primary region with it. A
Hub on a custom address needs no region, so none is saved there.

There is no user + password sign-in. **CI and scripts** use a service-user
API key, never a browser sign-in:

```sh
# environment only
export NORBIX_HOST=hub.example.com     # omit for norbix.ai
export NORBIX_API_KEY=nbsu_...
export NORBIX_PROJECT_ID=...
norbix db count orders

# or a profile
norbix login --api-key nbsu_... --project <id> --host hub.example.com --profile ci
```

The Hub version in every path (`/v3/...`) comes from the Hub's `/echo`; set
`NORBIX_HUB_VERSION` or `hub_version` in a profile only to override it. The
full design is in `AUTH_DESIGN.md`.

### Environments

A project with only PROD needs no env: every command works in PROD, with or
without `--env PROD`. A project with more than one environment (PROD, TEST, …)
needs the env named on every project command — `--env TEST`, `--prod` (short
for `--env PROD`), `NORBIX_ENV`, or a default saved with `norbix env use TEST`
(then printed on stderr by every command). Without it the command stops with
exit 2 `ENV_REQUIRED` and lists the environments; nothing is sent. Apps that
use the API or an SDK directly are not affected: with no env they work in PROD.

#### Moving TEST to PROD (promotion)

Build schemas, taxonomies and terms, templates, footers, signatures and
triggers in TEST, then move them up — never re-create them in PROD by hand
(the copies would get other ids and break triggers and term links).

```sh
norbix env promote --from TEST --to PROD          # preview (the default): nothing changes
norbix env promote --from TEST --to PROD --yes    # promote; prints the rollback anchor (or "Nothing to promote")
norbix env rollback --to PROD --version 279       # preview the undo; add --yes to run it
norbix env built-ins repair                       # built-in templates under PROD's ids; --yes to run
```

The preview shows a summary, every item by status (added / changed /
unchanged / deleted with its record count / kept), one line per source
integration with the choice that applies (`!` marks a real e-mail / SMS /
push sender) and what is never promoted (records, users, files, …).
By default Fake integrations are copied and everything else is left out;
change that per integration with `--seed <id>`, `--skip <id>` or
`--map <id>=<target id>`. A real run that would hide records stops with exit 3
until you add `--confirm-record-loss`. For these three commands `--dry-run`
means the Hub's preview (the request is sent with `dryRun: true`). `--json`
prints the Hub's answer as it is.

When a command creates or changes such content directly in an environment that
has a lower one (`db schema create --env PROD` while TEST exists), it still
runs, and stderr says:

```text
Note: PROD is promoted from TEST — make the change in TEST and run `norbix env promote --from TEST --to PROD`
```

#### One admin portal per environment

When each environment runs its own admin portal (the portal image started with
`ENV=TEST` on `test-admin.…` and `ENV=PROD` on `admin.…`), give each environment
its address. Password-reset, magic-link and invitation e-mails sent in that
environment then open its own portal, which confirms in the same environment:

```sh
norbix env admin-url set https://admin.example.com --prod
norbix env admin-url set https://test-admin.example.com --env TEST
norbix env admin-url show --env TEST     # TEST: e-mail links open https://test-admin.example.com — from its own admin URL
norbix project --env TEST                # the project, plus environmentAdminUrl {adminUrl, effectiveAdminUrl, source}
norbix env admin-url clear --env TEST    # back to the project admin URL
```

An environment without its own address uses the project admin URL
(`project admin-portal set-url`). The address's
origin is allowed through CORS automatically while it is set; promotion never
copies it.

## JSON output

Every command supports `--json` and prints clean JSON on stdout, so you can
pipe into `jq`:

```sh
norbix db find orders --json | jq '.list.items[] | ._id'
```

## Errors and exit codes

A failed call prints the message, the details the server gave (code, HTTP
status, URL, trace id, field errors) and what to do next — on **stderr**, so
stdout stays clean for data:

```sh
$ norbix files info a/b.txt
Error: File not found: "a/b.txt" does not exist in Local (nbin_1).
  code: CM-ERRORS-FILES-016
  status: 404
  url: https://nb-eu-germany.api.norbix.ai/v3/files/...
Hint: Check the id, the --env and the --project. List items first (e.g. `norbix files list --json`).
Docs: norbix files info --help
```

With `--json` the same information is one JSON document on stdout:
`{"error": {"code", "message", "status", "exit", "fieldErrors", "url", "traceId", "hint", "docs"}}`.

The exit code tells a script or an agent what went wrong, with or without
`--json`:

| code | meaning |
| --- | --- |
| 0 | success |
| 1 | unexpected / internal error |
| 2 | usage: bad flags or arguments, invalid JSON input, unknown command, missing config |
| 3 | confirmation required — a destructive command, a billing call or a delete ran without a terminal and without `--yes` |
| 4 | not authenticated / auth rejected (401, 403, no key) |
| 5 | not found (404) |
| 6 | validation rejected by the server (400 / 422) |
| 7 | network, timeout, endpoint unreachable |
| 8 | rate limited or server error (429, 5xx) |
| 9 | cancelled by you at a prompt |

Destructive commands (`delete`, `stop`, `regenerate`, `block`, `disable`,
`--many` updates) ask for confirmation in a terminal, and so do the billing
calls and every delete sent through `norbix hub`, `norbix api` or
`norbix raw` (see above). In a script, in CI or
under a coding agent there is nobody to ask, so they **exit 3 and send
nothing** unless you pass `--yes`. Preview any of them with `--dry-run`:
the request is built with your real auth, region and project, printed, and
not sent — so the values are not checked by the server (except a schema
bundle, see `norbix hub` above).

## Use with Claude Code / AI agents

The CLI is built to be driven by a coding agent from the shell — no MCP
server needed: one JSON document per call (`--json`), documented exit codes
(0–9), nothing destructive without `--yes`, `--dry-run` on every change, and
`norbix schema --json` to discover every command. Set a project up once:

```sh
norbix ai init                 # writes .claude/skills/norbix/SKILL.md + a CLAUDE.md block
norbix ai init --target all    # also AGENTS.md (Codex, OpenCode) and a Cursor rule
norbix ai init --update        # bring the files already here to this CLI's version
norbix ai init --from-hub      # the skills from your Hub instead of this CLI's copy
```

Next to the `norbix` skill, `ai init` writes the eight Norbix area skills
(`norbix-schema-design`, `norbix-email-templates`, `norbix-sms-push`,
`norbix-campaigns`, `norbix-workflows`, `norbix-membership`,
`norbix-integrations`, `norbix-project-setup`) — the same files the Norbix MCP
server serves. They name Norbix AI tools; from the shell the agent runs them
with `norbix ai tool call <name> --args '<json>'`. `--update` rewrites them
when this CLI carries a newer skill pack.

The agent rebuilds what it knows about your projects from one summary —
every project you may work on, with its environments, regions, enabled
modules, integrations (id, name, kind, default per environment), CORS origins
and languages; scoped to your roles and never holding a secret:

```sh
norbix ai context              # Markdown, for a prompt
norbix ai context --json       # the structured summary, with a "version"
norbix ai context --write      # also saves .norbix-ai/context.md (+ context.json, git-ignored)
```

In a folder set up with `norbix ai init`, `norbix login` writes that file and a
token renewal refreshes it when the summary changed; the agent re-reads it
after its own context was compressed.

The agent signs in by itself, in two steps (its shell commands time out
after ~2 minutes; the code lives 10 minutes):

```sh
norbix login --no-browser --json   # → {"status":"pending","userCode":"BCDF-GHJK","verificationUriComplete":"https://…/device?code=…","signInText":"Open this link to sign in:\nhttps://…","expiresIn":600,…}
norbix login --wait --json         # waits up to 90 s; exit 4 AUTHORIZATION_PENDING → run it again
```

It shows you the link and the code; you open it, check the code, pick the
roles it gets, and press Allow. It then works as an AI service user you can
remove any time (Account → AI service users). Not on norbix.ai? It adds
`--host <your dashboard>` to both steps. You can also sign in yourself with
`norbix login`. The written rules also tell the agent to start with
`norbix whoami --json`, to pass `--json` to everything it parses, to run
every change with `--dry-run` first and show it to you, and never to print
or ask for keys or tokens. In CI, give the agent `NORBIX_HOST` +
`NORBIX_API_KEY` + `NORBIX_PROJECT_ID` instead.

The recipe the agent follows is in [docs/AGENTS.md](docs/AGENTS.md); the
guarantees it relies on are in [docs/agent-contract.md](docs/agent-contract.md).

## Versioning

The major version is frozen at **v1** until the public launch.

- A breaking change is released as a **minor** (for example v1.2.0 → v1.3.0), never as a new major.
- Write it as `feat(<scope>): <what>` and add a line `Breaking: <what changed and what callers must do>` in plain words, in the pull-request body and in the commit message.
- Never mark it the conventional-commits way: no `!` in the title (`feat!:`), no BREAKING CHANGE footer. The `PR title` check fails a pull request that does.
- As a safety net, the release config (`.releaserc.json` → `releaseRules`) maps breaking commits to a minor, so one that slips through still does not bump the major.

## Development

```sh
npm install
npm run build          # compile TypeScript to dist/
./bin/run.js --help    # run the local build
```

Commands live in `src/commands/<topic>/<name>.ts` — one file per command
(oclif convention). Shared logic (auth resolution, config store, output) is in
`src/base.ts` and `src/lib/`.

## Files: pick your integration once

File commands need a files integration ID. Set it once:

```sh
norbix config set files_integration_id <id>
norbix files upload ./invoice.pdf invoices/2026/invoice.pdf
norbix files download invoices/2026/invoice.pdf
```

Or pass `--integration <id>` (env var: `NORBIX_FILES_INTEGRATION_ID`).

### The file commands

| Command | What it does |
| --- | --- |
| `norbix files list [path] [--page-size <n>] [--after <cursor>] [--all]` | List the files and folders under a path. No path lists the root. One call is one page (50 entries unless `--page-size` says otherwise); `--after` takes `list.startingAfter` of the page before, and `--all` reads every page and prints one merged list. |
| `norbix files info <path>` | Show one file's details: size, type, when it changed. |
| `norbix files max-upload-size [--mb <n>]` | Show or change the biggest file the project accepts, 1 to 5120 MB (500 until you change it). A bigger upload is refused when it is committed. |
| `norbix files get-by-id <id>` | Show one file by its stable id — the value a file field of a record stores (`db find --expand` returns it as the reference's `id`). |
| `norbix files sign <path> [--expires <seconds>]` | Get a temporary web address for the file that anyone with the link can open. |
| `norbix files upload <local> [remote]` | Upload a file. Without `remote` it keeps its own name in the root folder. |
| `norbix files download <remote> [local]` | Download a file. Without `local` it keeps its own name in the current folder. |
| `norbix files delete <path> [--yes]` | Delete one file. Asks first unless you pass `--yes`; without a terminal it exits 3 unless `--yes`. |
| `norbix files publish <path> [--folder]` | Give the file — or the whole folder — a link anyone can open, and print it. |
| `norbix files unpublish <path> [--folder]` | Take that link away again. |
| `norbix files integrations test <id>` | Check that the storage behind an integration really works. See below. |

Upload and download take more than one step, so the file bytes never pass
through Norbix:

* **upload** — ask for a short-lived upload address, send the bytes straight to
  storage, then tell Norbix the upload finished.
* **download** — ask for a short-lived download address, then fetch the bytes
  from storage.

`--content-type` overrides the type on upload; without it the type is guessed
from the file name.

### Publishing a file

`sign` and `publish` both give you a web address, and they are not the same
thing:

* **`sign`** hands out a *temporary* address that expires by itself. Good for a
  download button on a page somebody is already signed in to.
* **`publish`** makes the file public *until you say otherwise*. The address
  has no expiry and no sign-in: it works in an e-mail, in an `<img src>`, or in
  a browser on somebody else's phone.

```sh
norbix files publish invoices/2026/invoice.pdf
# https://api.norbix.ai/v3/files/public/nbpf_7hK2abc/invoice.pdf

norbix files unpublish invoices/2026/invoice.pdf
# invoices/2026/invoice.pdf is private again — its link now gives a 404
```

`--folder` does the same for a whole folder. That is **one** record however
many files sit under it, and every file inside becomes readable by putting its
path inside the folder after the link:

```sh
norbix files publish invoices --folder
# https://api.norbix.ai/v3/files/public/nbpf_folder1/
#   → .../nbpf_folder1/2026/invoice.pdf
```

Four rules worth knowing:

* Publishing the same thing twice gives the same link back — the first one is
  already in somebody's hands.
* A file cannot be unpublished on its own while a folder above it is public.
  The command says so and names the folder to switch off instead.
* Unpublishing a folder takes back every link inside it, per-file links
  included.
* Every dead link answers the same plain `404`: unknown, renamed, unpublished,
  deleted. A more precise answer would tell a stranger that the file is there.

### Testing an integration

`norbix files integrations test <id>` runs a live probe against the storage
behind the integration: it uploads a small file, reads it, lists its folder and
deletes it again. One line per step:

```sh
norbix files integrations test 55555555-5555-5555-5555-555555555555
# UploadFile   OK
# GetFile      FAILED
#                - NoSuchKey: the object was not found
# GetAllFiles  NOT_TESTED
# DeleteFile   NOT_TESTED
#  ›   Error: The files integration test failed: GetFile FAILED (2 later steps not tested).
```

`NOT_TESTED` means the step was skipped because an earlier one failed. The
command exits `0` only when every step is `OK`, so it works in a script or a
CI job. `--json` prints the steps as data and keeps the same exit code. The
probe writes to the storage, so the key needs the `files:create` permission.

## Tests

```sh
npm test
```

The tests build the CLI and run each command through oclif with `fetch`
replaced, so nothing leaves the machine and no account is needed. `HOME` points
at an empty temporary folder during the run, so your own `~/.norbix` settings
and login session are never read.

## Roadmap

- Standalone binaries (no Node needed): Homebrew, curl installer, Scoop/winget
- OS keychain storage for tokens
- `norbix logs list --follow` (live tail via SSE)

See `RESEARCH.md` for the full background on these choices.
