# `norbix code`

The cloud-function half of the Code module from the terminal: the functions a
[Code integration](https://docs.norbix.ai/cloud/code/integrations) may call,
their aliases and versions, a call by hand, a sample envelope for a local run,
and the last runs of a trigger or a scheduled task. The integration itself
(AWS Lambda, Azure Functions, Google Cloud Functions, Sandbox, …) is managed
with `norbix code integrations` / `norbix code integration
<id|save|test|confirm-delivery|enable|disable|delete>` — see
[docs/integrations.md](integrations.md#code-integrations).

Every command is covered by `tests/code-routes.test.ts`, which runs it through
the real SDK with `fetch` replaced and checks the verb, path, query and — for
`invoke` — the exact JSON body it sends. No test calls a provider.

All paths below are under `/{version}/code/functions`. They need `code:read` on
the integration (`code:execute` for `invoke`).

| command | what it prints | endpoint |
|---|---|---|
| `norbix code functions --integration <int_…> [--prefix <text>] [--tag <key>\|<key=value>] [--page-size <n>] [--after <cursor>]` | one row per function: id, display name, runtime, region, last modified, tags — read live from the provider; Azure integrations have no list | `GET /` |
| `norbix code qualifiers --integration <int_…> --function <id>` | the aliases and versions: name, kind (Alias / Version), the version an alias points at | `GET /qualifiers` |
| `norbix code invoke --integration <int_…> --function <id> [--qualifier <alias\|version>] [--payload '<json>' \| --payload-file <file>] [--async] [--run-as <usr_…>] [--config '<json>'] [--dry-run]` | Sync (default): the status code, the duration in ms, the function's output and the provider's request id. `--async`: that the call was accepted | `POST /invoke` |
| `norbix code event-sample --source <database\|membership\|files\|payments\|ai\|scheduler\|manual> [--event <name>] [--schema <sch_…>]` | the full envelope with sample data — the fixture for `sam local invoke`, `func start` or the Functions Framework | `GET /event-sample` |
| `norbix code runs --trigger <trg_…> \| --task <tsk_…> [--limit <1-50>]` | the last runs, newest first: fired at, event, succeeded, status code, duration, error, request id — a run through the Sandbox provider (API value `Fake`) also its `input`, the envelope the function received (`context.runAs.accessToken` masked, cut at 64 KB), pretty-printed under the row | `GET /runs` |

`--json` on any of them prints the raw answer. `invoke` sends the function a
`manual.invoke` envelope with the payload in `data.payload`; `context.runAs` is
you unless `--run-as` names a service user. `--payload` takes inline JSON,
`@file` or `-` (stdin); `--payload-file` a file path. `event-sample` prints the
envelope alone (not the response wrapper), so `> event.json` is a fixture a
local runner takes as-is.

```sh
norbix code functions --integration int_6rBACnEaxQ0x1jTiHtAuWV --prefix orders- --tag norbix=bookshop
norbix code qualifiers --integration int_6rBACnEaxQ0x1jTiHtAuWV --function orders-on-update
norbix code invoke --integration int_6rBACnEaxQ0x1jTiHtAuWV --function orders-on-update --qualifier prod \
  --payload '{"orderId":"6ac54a59212c29912eaddd81","dryRun":true}'
norbix code invoke --integration int_6rBACnEaxQ0x1jTiHtAuWV --function orders-nightly-payouts --payload-file payload.json --async
norbix code event-sample --source database --event database.record.updated --schema sch_7lPCzWonEvTQsheGDCaKq > event.json
norbix code runs --trigger trg_1p4R3gTobGZpD6fXvHT4rd --limit 10
```

The envelope your function receives and the SDK helper that parses it
(`parseFunctionEvent` in `@norbix.ai/ts`): [Cloud functions](https://docs.norbix.ai/cloud/concepts/code-functions).

## `norbix code marketplace`

The marketplace from the terminal: browse the listings (connectors), enable one
as a **connection** (`int_…`), run its validation steps, add **functions**
(`func_…`) to it, call one by hand, and read the last runs of a trigger or task
that calls marketplace functions. Concepts and the full contract:
[Marketplace](https://docs.norbix.ai/cloud/code/marketplace).

Every command is covered by `tests/code-marketplace-routes.test.ts` and, for
the Composio part (categories, discover, sources, catalog paging, the Composio
key), `tests/code-marketplace-composio.test.ts` (same seam as above: the real
SDK, `fetch` replaced; the verb, path, query and body are checked). No test
calls a vendor or Composio.

All paths below are under `/{version}/code/marketplace`.

| command | what it does | endpoint |
|---|---|---|
| `norbix code marketplace categories` | one row per category key (email, crm, database, …): the listings this host shows in it over every source (Norbix, MCP, Composio), the project's enabled connections and enabled functions in this environment; then the catalog size the host reports (`totalListings` — it changes with the host, so read it here). `--json` the answer as it came | `GET /categories` |
| `norbix code marketplace discover --category <key> \| --vendor <key> [--page-size <1-50>] [--starting-after <token>]` | what the project can use for one need, in three groups: `ready` (added functions: invoke them), `onConnection` (tools of an enabled connection: add one with `functions add`), `notConnected` (listings to enable first). Each item: title, source, vendor, the next step and what is `missing` (`ComposioKey`, `SignIn`, `Validation`), ids and tools (`+N more` past 25). Exactly one of `--category` / `--vendor`, refused before any call. Each group pages apart; the answer ends with the token for `--starting-after` when there is more. Never calls Composio (stored tool lists only) | `GET /discover` |
| `norbix code marketplace listings [--search <text>] [--tags\|--tag <tag or category key>]… [--source <norbix\|mcp\|composio>]… [--category <Category>]… [--transport <Rest\|Mcp\|Code\|Internal\|Sdk>]… [--official] [--kind Connector\|Workflow] [--page-size <n>] [--starting-after <token>]` | the catalog this host shows; `--kind Workflow` lists the curated workflows; `--source composio --tag email` the Composio toolkits of one category; pages with `list.startingAfter` | `GET /listings` |
| `norbix code marketplace listings <ml_…>` | one listing in full: install form (config and secret fields), validation steps, functions with key, form kind, parameters and inputs | `GET /listings/{id}` |
| `norbix code marketplace listings <ml_…> --tokens <function key>` | the `@Model.X` tokens that function of the listing reads, one per line — before it is added to a connection | `GET /listings/{id}/functions/{key}/tokens` |
| `norbix code marketplace listing-tools <ml_…> [--prefix <text>] [--page-size <1-100>] [--starting-after <tool key>]` | a listing's tools before any connection exists (a Composio toolkit's tools or another listing's functions), sorted by key: key — name — read-only — description per line; `--prefix` keeps the keys or names that start with it (any case), a page holds 1-100 (default 25), and with `hasMore` the output ends with the total and the command for the next page; no connection or Composio key needed; `--json` the answer as it came (`tools`, `total`, `hasMore`) | `GET /listings/{id}/tools` |
| `norbix code marketplace install-workflow <ml_…> [--ref <key=value>]… [--name <text>] [--identity <usr_…>] [--wait <seconds>]` | fills a workflow listing's references and saves a new workflow's draft in the current environment; nothing runs and nothing is published. A malformed `--ref` is refused locally. After `CM-ERRORS-MARKETPLACE-036` the listing is read once and the hint names what it wants. The command ends when the draft can be read and run (`--wait`, default 15 s, 0 = do not wait); still missing after that is a warning on stderr, not a failure | `POST /listings/{id}/install-workflow`, then `GET /code/workflows/{id}/draft` until it answers |
| `norbix code marketplace connections list` | the project's connections in the current environment | `GET /integrations` |
| `norbix code marketplace connections get <int_…>` | one connection: listing, config, on/off, `lastValidationSteps` (never secrets) | `GET /integrations/{id}` |
| `norbix code marketplace connections enable --listing <ml_…> [--name <text>] [--config k=v]… [--secret k=v]… [--id <int_…>]` | enables the listing as a new connection and prints the minted id; `--id` saves an existing one again (no `--secret` keeps the stored secrets) | `POST /integrations` |
| `norbix code marketplace connections enable <int_…>` | turns a turned-off connection back on | `POST /integrations/{id}/enable` |
| `norbix code marketplace connections disable <int_…> [--yes]` | turns it off | `POST /integrations/{id}/disable` |
| `norbix code marketplace connections delete <int_…> [--yes]` | deletes it with its secrets and functions | `DELETE /integrations/{id}` |
| `norbix code marketplace connections validate <int_…>` | runs the listing's steps; prints each step (`ok` / `failed` / `skipped`, required or not, message) and whether functions can be added | `POST /integrations/{id}/test` |
| `norbix code marketplace connections tools <int_…>` | an MCP connection's tool catalog, stored at its last `validate`: a table of name, access (`read-only` / `writes` / `writes (destructive)`, from the server's own hints) and the first line of the description, then when it was listed and its hash; `--json` the full catalog with every tool's `inputSchema` (JSON Schema as text), `listedAt`, `catalogHash`, `truncated`. No catalog (never validated, not an MCP connection) → `CM-ERRORS-MARKETPLACE-020` | `GET /integrations/{id}/tools` |
| `norbix code marketplace connections sign-in <int_…> [--open]` | starts the OAuth sign-in of an MCP connection: prints the vendor's sign-in link (`authorizeUrl`, works once, until `expiresAt`) and the redirect URL the vendor app must allow; `--open` also opens the link in this machine's browser (never over SSH). The vendor sends the browser back to the gateway, which stores the tokens; then `connections get` shows `signedIn` | `POST /integrations/{id}/oauth/start` |
| `norbix code marketplace connections sign-out <int_…>` | signs an MCP connection out of OAuth: deletes the stored vendor tokens and asks the vendor to revoke the token; prints whether it was signed in and the outcome — revoked, the vendor has no revocation endpoint, or the revoke failed (the token is deleted here in every case). `--dry-run` supported | `POST /integrations/{id}/oauth/sign-out` |
| `norbix code marketplace connections access <int_…>` | who may use the connection: one row per role (account and project roles) with the package it holds — Viewer, Functions only, Read-only, Full access or `—` — plus `+ Manage`, `+ Custom (<policy>)` and `(fixed)` for Root and Project Admin, the role id, a note when the safe default (Read-only for Projects Developer) was not applied, the packages, the tool / function counts and the tools reachable only through Full access; `(not by you)` on a row you may not change (`canChange`), or one line when you cannot change any (`canManage: false`); on a curated preset, the tools classed by the preset's own list instead of the server's hint (`curated`) and the tools kept out of Full access and Functions only (`excludedFromFullAccess`) — tick those in a custom policy; `--json` the whole matrix | `GET /integrations/{id}/access` |
| `norbix code marketplace connections access set <int_…> --role <role id> --package <None\|Viewer\|FunctionsOnly\|ReadOnly\|FullAccess> [--manage]` | gives the role one package (case and dashes ignored: `read-only`); without `--manage` the role loses Manage. Needs `membership:managePolicies` | `PUT /integrations/{id}/access/roles` |
| `norbix code marketplace connections access custom <int_…> --role <role id> [--from <package>] [--tool <name>]… [--function <func_…>]… [--manage] [--new-policy]` | a custom policy for the role: the `--from` package (default `None`) plus the ticked tools and functions; prints the policy id, created or updated, and how many roles hold it. `--new-policy` writes a new one for this role only when its custom policy is shared | `POST /integrations/{id}/access/roles/custom` |
| `norbix code marketplace connections secrets set <int_…> --secret k=v…` | replaces **all** stored secrets of the connection | `PUT /integrations/{id}/secrets` |
| `norbix code marketplace connections secrets reveal <int_…> [--yes]` | prints the stored secrets in plain text as `key=value`; asks first (the values land in your terminal); the gateway may refuse it for your role | `POST /integrations/{id}/secrets/reveal` |
| `norbix code marketplace connections token-mappings <int_…> --file <json\|@file\|-> [--yes]` | replaces the connection's shared token mappings (every function inherits them; its own win): a JSON array of `{"key", "value", "resolver"}` or an object with `tokenMappings`; the whole list, `[]` clears | `PUT /integrations/{id}/token-mappings` |
| `norbix code marketplace connections catalog <int_…> [--prefix <text>] [--page-size <1-500>] [--starting-after <function key>]` | the functions the connection's listing offers (what `functions add --key` takes): key — display name — description per line; `--prefix` keeps the keys or names that start with it (any case), a page holds up to 500 (a Composio toolkit can offer hundreds), and with `hasMore` the output ends with the command for the next page; `--json` every definition in full and `hasMore` | `GET /integrations/{id}/catalog` |
| `norbix code marketplace functions list --connection <int_…>` | the functions added to a connection | `GET /integrations/{id}/functions` |
| `norbix code marketplace functions tokens <func_…> --connection <int_…>` | the `@Model.X` tokens the function reads — what a trigger action or a scheduler task must map | `GET /integrations/{id}/functions/{func}/tokens` |
| `norbix code marketplace functions get <func_…> --connection <int_…>` | one function: key, arguments, inputs, template, mappings | `GET /integrations/{id}/functions/{func}` |
| `norbix code marketplace functions add --connection <int_…> --key <key> [--name <text>] [--arguments '<json>'] [--arg k=v]… [--input name[:type[:required]]]…` | adds a function and prints the minted id | `POST /integrations/{id}/functions` |
| `norbix code marketplace functions enable\|disable\|delete <func_…> --connection <int_…>` | turns it on / off, deletes it | `POST …/enable`, `POST …/disable`, `DELETE …` |
| `norbix code marketplace functions invoke <func_…> [--payload '<json>' \| --payload-file <file>]` | calls it as you; prints `isSuccess`, `output`, `vendorRequestId` | `POST /functions/{func}/invoke` |
| `norbix code marketplace runs --function <func_…> \| --trigger <trg_…> \| --task <tsk_…> \| --connection <int_…> [--limit <1-50>] [--details]` | the last runs, newest first: `--function` every run of one function from every source (invoke, trigger, scheduler; 50 kept), `--trigger` / `--task` the runs it started (20 kept), `--connection` the tool calls an AI chat made on an MCP connection without a saved function (rows carry `integrationId` and `toolName`). A row has `status` (`ok` / `failed` / `skipped`), `durationMs`, `source`, `correlationId`, `hasDetails`; a Sandbox-vendor run (API value `Fake`) also its `input` (secrets `***`), pretty-printed under the row. `--details` adds each run's log lines (input, steps, answer or error) for rows with `hasDetails: true`; any other row says "details need the project's logs on" | `GET /functions/runs`; `--details`: `GET /logs/audit?targetCorrelationId=…` per row |

Notes:

- `--arguments` takes inline JSON, `@file` or `-`. The wire stores every
  argument as text, so a non-string JSON value is sent as its JSON text
  (`"filter": {"status":"paid"}` → `filter = '{"status":"paid"}'`,
  `"pageSize": 20` → `"20"`). `--arg key=value` sets one argument and wins over
  `--arguments`.
- Razor tokens are allowed inside argument values: `@Model.Request.<name>`
  reads the caller's payload (declare it with `--input <name>`; a `required`
  input missing from the payload is refused before the vendor is called),
  `@Model.Project.Id` the project.
- On an MCP connection (the generic MCP server listing or a preset such as
  GitHub) the functions are the server's tools: `--key` is a tool name from
  `connections tools`, and `--arg` / `--arguments` bind the tool's arguments
  (tokens allowed). The server checks the values against the tool's input
  schema on Add (unknown tool, missing required argument, unknown argument,
  wrong type are refused). Invoke answers `{ text, json, content }`.
- `functions add` is refused (`CM-ERRORS-MARKETPLACE-013`) until every step the
  listing marks required has passed — run `connections validate` first; its
  last line says whether functions can be added.
- `delete` and `disable` ask first; pass `--yes` in a script. Every command
  that changes something takes `--dry-run`. `--json` prints the raw answer.
- Token mappings, the function catalog and revealing a stored secret are not
  commands here; use plain-word access (see the README):
  `norbix hub code marketplace integration token mappings set --integrationViewId <int_…> --tokenMappings:json '[…]'`,
  `norbix hub code marketplace function catalog get --integrationViewId <int_…>`,
  `norbix hub code marketplace integration secrets reveal --integrationViewId <int_…>`.

### Recipe: query your own database through a marketplace function

Norbix Database is a built-in listing: enabling it picks the project's
database integration on its own (when there is exactly one) and validates at
once.

```sh
# 1. What does the listing offer? (functions, parameters, validation steps)
norbix code marketplace listings ml_norbix_database_v1

# 2. Enable it — prints the new connection id
norbix code marketplace connections enable --listing ml_norbix_database_v1
#   Connection int_6rBACnEaxQ0x1jTiHtAuWV created.
#   Next: norbix code marketplace connections validate int_6rBACnEaxQ0x1jTiHtAuWV

# 3. Validate — the database must open before functions can be added
norbix code marketplace connections validate int_6rBACnEaxQ0x1jTiHtAuWV
#   ok      database.connect  Database opens (required)
#
#   Functions: can be added.

# 4. Add db.find: paid orders of the customer the caller names
norbix code marketplace functions add --connection int_6rBACnEaxQ0x1jTiHtAuWV --key db.find --name "Paid orders" \
  --arguments '{"collection":"orders","filter":{"status":"paid","customerId":"@Model.Request.customerId"},"sort":{"createdAt":-1},"pageSize":20}' \
  --input customerId:string:required
#   Function func_4hT8rW2nQ6xLmP0vZ3kJ1c added.

# 5. Call it by hand
norbix code marketplace functions invoke func_4hT8rW2nQ6xLmP0vZ3kJ1c --payload '{"customerId":"6ac54a59212c29912eaddd81"}'
#   { "isSuccess": true, "output": { … the records … }, "vendorRequestId": … }

# 6. After a trigger or a scheduler task calls it (cloud: the trigger's
#    Marketplace action, with a run-as service user), read its last runs
norbix code marketplace runs --trigger trg_1p4R3gTobGZpD6fXvHT4rd --limit 10

# 7. Every run of the function — your invoke in step 5 too — with what it
#    received and answered. Details exist only while the project's logs are on
#    in that environment; other rows say so. One run's lines alone:
#    norbix logs trail <correlationId>
norbix code marketplace runs --function func_4hT8rW2nQ6xLmP0vZ3kJ1c --limit 5 --details
#   { "event": "invoke", "source": "user", "status": "ok", "durationMs": 42, "hasDetails": true, … }
#   details:
#     2026-10-13T08:01:00.010Z Information marketplace:run:started  …
#     2026-10-13T08:01:00.052Z Information marketplace:run:completed  …
```

The function runs as the caller: a manual `invoke` as you, a trigger or a
scheduler task as its run-as user. That user's roles decide which collections
`db.find` may read.

## `norbix code workflows`

A workflow is a definition of steps
(actions, database and AI steps, branches, loops, waits for a delay, an event
or an approval) that runs as its execution identity. The definition is JSON on
the wire; the CLI also reads and writes YAML (`yaml` package, at the edge
only). Every command mirrors one route under `/{version}/code/workflows`
(Hub; `--app-user` uses the Api host's twin) and is covered by
`tests/code-workflows-routes.test.ts` (the real SDK, `fetch` replaced; the
verb, path, query and body are checked). `--env` is the `norbix-env` header,
as everywhere; workflows live per environment.

| command | what it does | endpoint |
|---|---|---|
| `norbix code workflows list [--enabled\|--disabled] [--search <text>] [--limit <n>] [--after\|--before <cursor>]` | the workflows, newest first (`--search`: name has the text): id, name, published version, `hasDraft`, `isEnabled` (`disabledReason`), last run, waiting runs | `GET /` |
| `norbix code workflows get <wf_…> [--version <n>] [--format json\|yaml]` | one workflow — the latest published definition or version `n` (`pinnedVersion`); `--format yaml` prints the definition alone as YAML, ready to edit and `save` | `GET /{id}` |
| `norbix code workflows save --file <flow.yaml\|flow.json\|->` | saves the file as the **draft**: a new workflow without `workflowId`, that workflow's draft with it; YAML or JSON by extension, by content for stdin; prints id, version, draft, warnings | `PUT /` |
| `norbix code workflows validate --file <…>` | every save check, nothing written: `Valid.` or `NOT valid`, then each error and warning (code, step, message, path, line:column), then **what each step takes and gives** (`checkAd: takes record of ads (from the start) → gives json`; the steps it also `uses`; what a field that takes the whole input can take) — from the answer's `ports`; **exits 6** when not valid (also with `--json`) | `POST /validate` |
| `norbix code workflows publish <wf_…> [--yes]` | the draft becomes published version N+1 | `POST /{id}/publish` |
| `norbix code workflows start-event <wf_…> --source database\|membership\|files\|payments\|ai --event <event> [--schema <collection>] [--condition '<code>'\|--condition-file <f>]` | saves the event that starts the workflow into the **draft** (made from the latest published version when there is none); publishing it writes that module's trigger, linked to the workflow — the trigger commands cannot change it (`CM-ERRORS-WORKFLOWS-052`). `--schema` only for database. The condition reads `Old`, `New` and `Event` (`return New.status == "review";`) and is compiled on save (`-051`). The same start again saves nothing; a different start is refused (`-054`). `save`, `publish`, `enable` and `disable` print the start as `starts on: …` | `PUT /{id}/start-event` |
| `norbix code workflows draft <wf_…> [--format json\|yaml]` | the draft (`--format yaml`: its definition as YAML) | `GET /{id}/draft` |
| `norbix code workflows draft <wf_…> --discard [--yes]` | deletes the draft; the published version stays | `DELETE /{id}/draft` |
| `norbix code workflows versions <wf_…>` | the published versions: number, when, by whom, name, step count | `GET /{id}/versions` |
| `norbix code workflows diff <wf_…> --from <n> --to <m>` | added / removed / changed steps (with the changed paths) and changed top-level fields | `GET /{id}/versions/diff` |
| `norbix code workflows delete <wf_…> [--yes]` | deletes it; waiting runs are cancelled | `DELETE /{id}` |
| `norbix code workflows enable <wf_…>` | turns it on (and resets the runaway counters) | `PUT /{id}/enable` |
| `norbix code workflows disable <wf_…> [--yes]` | turns it off: no new run; runs in flight continue | `PUT /{id}/disable` |
| `norbix code workflows invoke <wf_…> [--payload '<json>'\|--payload-file <f>] [--wait <0-30>] [--version draft\|<n>] [--follow [--timeout <s>]]` | starts a run (`waitSeconds`, `runVersion`); finished within the wait: status, output, duration, error; not finished: the run id and `running` / `waiting`. `--follow` polls the run (`workflows.waitForRun`) until it finishes or parks on a wait and prints it like `run`; past `--timeout` (default 60 s) it exits 7 with the run id | `POST /{id}/invoke` (+ `GET /runs/{runId}`) |
| `norbix code workflows test <wf_…> --source database\|membership\|manual [--event <e>] [--collection <c> --record <id>] [--user <usr_…>] [--edits '<json>'\|--edits-file <f>] [--payload '<json>'\|--payload-file <f>] [--version draft\|<n>] [--follow [--timeout <s>]]` | starts a **real** run as the event would: a database record (`--edits` laid over it for an update), a Membership user, or a manual payload; runs the draft when there is one. Answers like `invoke`; `--follow` the same | `POST /{id}/test` (+ `GET /runs/{runId}`) |
| `norbix code workflows runs <wf_…> [--status <s>] [--version <n>] [--from <iso>] [--to <iso>] [--limit <n>]` | the workflow's runs, newest first | `GET /{id}/runs` |
| `norbix code workflows run <wfr_…>` | one run: status, version, source, timing, what it waits on (a group approval on its own line: `approve: group approval — 1 of 2 approvals, waiting for usr_…`), its error, then a step table — step, kind, status (approval decision), attempt, pass, item (the element of a foreach, `#0` first, empty for a plain step), duration — and the output; `--json` the whole run with every step's input and output | `GET /runs/{runId}` |
| `norbix code workflows logs <wfr_…> [--step <stepId>] [--level Information\|Warning\|Error]` | the run's log lines (needs the Logs module on and `logs:read`) | `GET /runs/{runId}/logs` |
| `norbix code workflows waiting [--mine\|--assignee <usr_…>] [--kind approval\|event\|delay\|child] [--workflow <wf_…>] [--key <key>] [--status <s>] [--app-user]` | the inbox as a table, one row per wait (`--json` for the answer): runs waiting on a person, an event or a delay; under the table one line per group approval (run, step, approvals so far, who has not answered); `--mine` = `assignee=me` (leaves out a group approval you have already answered) | `GET /runs` (Hub, or Api with `--app-user`) |
| `norbix code workflows resume <wfr_…> [--step <id>] [--decision approved\|rejected] [--payload '<json>'] [--reason "<why>"] [--app-user] [--yes]` | resumes a waiting run (answers an approval, delivers an event); `--reason` is kept with the answer and shown on the run; an approval may also ask an AI agent, shown as the slot `AI agent <id>` with the reason of its answer (an answer on that slot must pass the agent's `accept` check: `CM-ERRORS-WORKFLOWS-043`); a group approval counts your answer and the run may still be `waiting` until enough people answered (a second answer by you: `CM-ERRORS-WORKFLOWS-016`); a wait on a child run cannot be resumed by hand (`CM-ERRORS-WORKFLOWS-016`); prints the run | `POST /runs/{runId}/resume` (Hub, or Api with `--app-user`) |
| `norbix code workflows resume --workflow <wf_…> --key <key> [--step] [--decision] [--payload] [--reason] [--yes]` | the same, the run found by its wait's `key` (for an outside system); Hub only | `POST /{id}/resume` |
| `norbix code workflows retry <wfr_…> [--step <id>] [--yes]` | a new attempt of the failed step from its stored input; the run continues | `POST /runs/{runId}/retry` |
| `norbix code workflows cancel <wfr_…> [--reason <text>] [--yes]` | stops a running or waiting run | `POST /runs/{runId}/cancel` |
| `norbix code workflows resume-link <link\|token>` | what a signed resume link from a notification will do — workflow, run, step, decision, assignee, expiry; changes nothing; no sign-in needed (Api host) | `GET /resume/{token}` |
| `norbix code workflows resume-link <link\|token> --use [--yes]` | answers the wait with the link, as its assignee; prints the run (a group approval may still be `waiting`) | `POST /resume/{token}` |
| `norbix code workflows schema [--format json\|yaml]` | the definition's JSON Schema, every step kind (config / output schema, permissions it needs), the binding families | `GET /schema` |
| `norbix module enable workflows` | turns the workflows switch on for the whole project, every environment at once (one switch per project; on by default) | `PUT /enable` |
| `norbix module disable workflows [--yes]` | refused since 2026-11-17 (`CM-ERRORS-WORKFLOWS-045`) — workflows are part of every project and cannot be switched off; stop one workflow with `code workflows disable <id>` | `PUT /disable` |

Notes:

- `resume` takes the run id **or** `--workflow` with `--key` — exactly one;
  both or neither is a usage error (exit 2).
- **Group approval.** A wait step with `require` (`"all"` or a number) asks
  several people and keeps every answer. `resume --decision approved` records
  yours; the run goes on once enough people approved, and follows the step's
  `rejected` edge once that number can no longer be reached. Until then the
  command prints the run still `waiting`, with a line such as
  `approve: group approval — 1 of 2 approvals, waiting for usr_…`. `run` and
  `waiting` print the same line; `--json` has it as `waitingOn[].require` and
  `waitingOn[].answers` (`userId`, `decision`, `at`).
- `--app-user` (on `waiting` and `resume <runId>`) calls the Api host's twin
  route, for an app user's login (a project user, not a team member): it lists
  and answers only that user's own approvals. The CLI does not guess from the
  login which host to use. The signed resume links in an approval e-mail
  (`/code/workflows/resume/{token}`) are usually opened by the approver's
  browser; `resume-link` checks one (or, with `--use`, answers it) from the
  terminal — pass the whole link or only the token.
- `publish`, `draft --discard`, `delete`, `disable`, `resume`, `resume-link
  --use`, `retry`, `cancel` and `module disable workflows` ask first; pass `--yes` in a script (without it
  they exit 3 and send nothing). Every command that changes something takes
  `--dry-run`. `--json` prints the raw answer.

### Recipe: from a YAML file to a run

```sh
# 1. What a definition may contain (step kinds, their config, bindings)
norbix code workflows schema --format yaml > workflow-schema.yaml

# 2. Write flow.yaml — e.g. load an order, wait for an approval, send an e-mail
#    (schemaVersion: "1", name, executionIdentityId: usr_…, steps: [...])

# 3. Check it; exit 6 and the errors with path and line when it is not valid
norbix code workflows validate --file flow.yaml

# 4. Save it as the draft — prints the new id
norbix code workflows save --file flow.yaml
#   Workflow wf_3kQ9mZ2vXc8LpR4wT7yH1n (Approve big orders) saved (draft).

# 5. Try the draft before publishing, and follow the run to its end
norbix code workflows invoke wf_3kQ9mZ2vXc8LpR4wT7yH1n --version draft \
  --payload '{"orderId":"6ac54a59212c29912eaddd81"}' --wait 0 --follow

# 6. Publish (version 1); later edits: get --format yaml > flow.yaml, edit, save, diff, publish
norbix code workflows publish wf_3kQ9mZ2vXc8LpR4wT7yH1n --yes

# 6b. Start it on an event: every new moto_listings record with status "review"
norbix code workflows start-event wf_3kQ9mZ2vXc8LpR4wT7yH1n --source database \
  --event database.record.inserted --schema moto_listings \
  --condition 'return New.status == "review";'
norbix code workflows test wf_3kQ9mZ2vXc8LpR4wT7yH1n --source database \
  --collection moto_listings --record 6ac54a59212c29912eaddd81 --follow
norbix code workflows publish wf_3kQ9mZ2vXc8LpR4wT7yH1n --yes   # writes the trigger

# 7. Read a run, its steps and its log lines
norbix code workflows runs wf_3kQ9mZ2vXc8LpR4wT7yH1n --status failed
norbix code workflows run wfr_5nB2xQ7wLk9RmT3vYc1HdP
norbix code workflows logs wfr_5nB2xQ7wLk9RmT3vYc1HdP --step notify

# 8. A failed step: retry it. A run waiting on an approval: answer it
norbix code workflows retry wfr_5nB2xQ7wLk9RmT3vYc1HdP --yes
norbix code workflows waiting --mine
norbix code workflows resume wfr_5nB2xQ7wLk9RmT3vYc1HdP --decision approved --yes
```

### Recipe: check a new record with the AI, with built-in steps only

A record starts the workflow, the AI looks at the record and its photos, a condition reads the
answer, and one guarded update writes the outcome. No Code function: every step is built in.

How the data moves:

- **A step reads what the step before gives** as `@Model.Input` (in a `condition` or a
  `transform`: `Input`). For the first step that is the record that started the run, so no step
  reads the record again.
- **Ask AI takes the record itself**: `context: "@Model.Input"`. Its file fields go to the model
  as files (read as the workflow's identity, which needs `files:read`), the other fields as data
  beside the prompt. `contextExclude` names the fields that must not be sent. The prompt only
  says what to do.
- **The answer is checked** against `jsonSchema`. `reask: 1` asks once more, at once, when the
  answer is not that JSON (0 = never, the default; at most 3). A wrong answer after that fails
  the step — here the error exit sends the ad to a person.
- **After a condition the input is true / false.** A later step names the earlier step in `uses`
  and reads it by name: `@Model.Steps.checkAd.Output.json.reason`.

```yaml
# ad-check.yaml — put your own collection and field names in place of ads / status / ownerPhone
schemaVersion: "1"
name: Ad check
description: Check every new ad with the AI, then approve it, deny it or leave it for a person.
executionIdentityId: usr_46m4OEbNR81EzbdHWWQ6sA   # a service user of the project — see the rights below
trigger:
  source: database
  event: database.record.inserted
  schema: ads
  condition: return New.status == "pending";
steps:
  - id: checkAd
    kind: ai.invoke
    name: Ask the AI about the ad and its photos
    next: decide
    onError:
      action: goto
      goto: needsReview
    config:
      prompt: |-
        Check this ad for a motorcycle marketplace. The ad is the data that comes with this message;
        its photos are attached. textOk: the text offers one clear item that fits the marketplace.
        imagesOk: every photo shows that item and has no contact details on it.
        Give a confidence from 0 to 1 and a short reason.
      context: "@Model.Input"
      contextExclude: [ownerPhone, ownerEmail]
      jsonSchema:
        type: object
        properties:
          textOk: { type: boolean }
          imagesOk: { type: boolean }
          confidence: { type: number, minimum: 0, maximum: 1 }
          reason: { type: string, maxLength: 1000 }
        required: [textOk, imagesOk, confidence, reason]
        additionalProperties: false
      reask: 1
      temperature: 0
  - id: decide
    kind: condition
    name: Is the answer good enough to decide without a person?
    then: approve
    else: deny
    config:
      expression: return Input.textOk == true && Input.imagesOk == true && Input.confidence > 0.8;
  - id: approve
    kind: database.update
    uses: [checkAd]
    config:
      collection: ads
      id: "@Model.Trigger.New._id"
      filter: { status: pending }
      update:
        status: approved
        reviewReason: "@Model.Steps.checkAd.Output.json.reason"
  - id: deny
    kind: database.update
    uses: [checkAd]
    config:
      collection: ads
      id: "@Model.Trigger.New._id"
      filter: { status: pending }
      update:
        status: denied
        reviewReason: "@Model.Steps.checkAd.Output.json.reason"
  - id: needsReview
    kind: database.update
    config:
      collection: ads
      id: "@Model.Trigger.New._id"
      filter: { status: pending }
      update: { status: manual }
```

```bash
norbix code workflows validate --file ad-check.yaml
#   Valid — 2 warnings.
#   …
#   Data (what each step takes and gives):
#     start → gives record of ads
#     checkAd: takes record of ads (from the start) → gives json  [context takes text | json | record | records | event]
#     decide: takes json (from checkAd) → gives boolean
#     approve: takes boolean (from decide, then); also uses checkAd: json → gives json
#     deny: takes boolean (from decide, else); also uses checkAd: json → gives json
#     needsReview: takes json (from checkAd, onError.goto) → gives json
norbix code workflows save --file ad-check.yaml
norbix code workflows publish wf_… --yes        # writes the trigger on ads
```

The workflow runs as its **execution identity**, a service user (`norbix membership users …`, or
Cloud → Membership). For this workflow it needs `ai:read` on the LLM integration, `files:read`
(the photos of the record are read as this user) and `database:update` on the collection.
`validate` and `save` say which right is missing, per step (`CM-ERRORS-TRIGGERS-014`). With no
`executionIdentityId` the environment's default identity runs it, and must hold the same rights.
The project also needs the Scheduler module on and an LLM integration — a default one, or
`llmIntegrationId: int_…` on the step.

The two warnings say that `Output.json.reason` is read from an AI answer, whose fields are
checked when the run reads them. A connection that carries a format the next step cannot take
is an error, not a warning (`CM-ERRORS-WORKFLOWS-055`) — for example a true / false into a
field that takes the whole input as a document.
