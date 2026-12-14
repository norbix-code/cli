# `norbix scheduler`

Manage scheduler tasks from the terminal. A task runs on a cron and, each time
it fires, sends an email campaign, calls a cloud function ("Code call") or
starts a workflow ("Workflow call"). Every Scheduler endpoint has a command.

Every command is covered by `tests/scheduler-routes.test.ts`, which runs it
through the real SDK with `fetch` replaced and checks the verb, path, query and
— for every `save` — the exact JSON body it sends. No test sends an e-mail.

All paths below are under `/{version}/scheduler`.

## Module

| command | what it does | endpoint |
|---|---|---|
| `norbix module enable scheduler` | turn the scheduler module on | `PUT /enable` |
| `norbix module disable scheduler [--yes]` | turn it off: every task stops firing (the tasks are kept) | `PUT /disable` |

The gateway answers these two routes on **PUT** only. The CLI sends PUT from
version 1.9.1 on (it uses `@norbix.ai/ts` 4.6.0); older CLI versions send GET,
which the gateway refuses — update the CLI.

## Tasks

| command | what it does | endpoint |
|---|---|---|
| `norbix scheduler list [--type <type>] [--enabled \| --no-enabled] [--page-size <n>] [--after <cursor>]` | list the tasks | `GET /tasks` |
| `norbix scheduler get <id>` | show one task | `GET /tasks/{id}` |
| `norbix scheduler runs <id> [--take <1-50>]` | the task's latest runs, newest first: when, outcome (`Fired` / `Failed` / `Skipped`), reason code, who it ran as, the detail of a failure | `GET /tasks/{id}/runs` |
| `norbix scheduler save --name <n> --cron <cron> [--execution-identity <id\|default>] [--initiator <usr_…>] --template <id> --integration <id> --audience <a> [--id <id>] [...]` | create a task, or update it with `--id` | `POST /tasks` |
| `norbix scheduler save code --name <n> --cron <cron> --integration <int_…> --function <name> [--qualifier <q>] [--async] [--config <json>] [--token k=v]… [--id <id>] [...]` | a "Code call" task: call a cloud function on the cron | `POST /tasks` |
| `norbix scheduler save workflow --name <n> --cron <cron> --workflow <wf_…> [--payload k=v \| '{json}' \| @file.json]… [--id <id>] [...]` | a "Workflow call" task: start a workflow on the cron; `norbix scheduler save --workflow <wf_…>` saves the same task | `POST /tasks` |
| `norbix scheduler save webhook --name <n> --cron <cron> --destination <whd_…> [--payload k=v]… [--id <id>] [...]` | a "Webhook call" task: call a web address (a webhook destination) on the cron | `POST /tasks` |
| `norbix scheduler enable <id> [--yes]` | switch it on — it fires on its next cron tick | `PUT /tasks/{Id}/enable` |
| `norbix scheduler disable <id> [--yes]` | switch it off | `PUT /tasks/{Id}/disable` |
| `norbix scheduler delete <id> [--yes]` | delete it | `DELETE /tasks/{Id}` |

`save`, `enable`, `disable` and `delete` change what the project sends, so they
ask first: in a script or an agent pass `--yes`, and preview with `--dry-run`
(prints the request, sends nothing).

`list --type` is one of `EmailCampaign`, `PushCampaign`, `SmsCampaign`,
`CodeFunctionalCall`, `MarketplaceFunctionCall`, `WorkflowCall`, `WebhookCall`; `--enabled` shows only enabled tasks,
`--no-enabled` only disabled ones, neither shows both.

## Saving a task

```bash
# Every Monday at 09:00 UTC, send template tpl_123 to every user tagged "beta".
norbix scheduler save --name "Weekly digest" --cron "0 9 * * 1" \
  --initiator usr_123 --template tpl_123 --integration int_123 --audience all-users --tag beta --yes

# Change it: the same command with --id, every field again.
norbix scheduler save --id tsk_456 --name "Weekly digest" --cron "0 10 * * 1" \
  --initiator usr_123 --template tpl_123 --integration int_123 --audience all-users --tag beta --yes

# Save it switched off, then turn it on later.
norbix scheduler save --name "Launch mail" --cron "0 8 1 * *" --initiator usr_123 \
  --template tpl_123 --integration int_123 --audience emails --email ada@example.com --no-enabled --yes
norbix scheduler enable tsk_789 --yes
```

The first command sends:

```json
{
  "name": "Weekly digest",
  "cron": "0 9 * * 1",
  "initiatorUserId": "usr_123",
  "isEnabled": true,
  "stopOnError": false,
  "task": {
    "type": "EmailCampaign",
    "campaign": {"source": "AllUsers", "templateId": "tpl_123", "integrationId": "int_123", "userTags": ["beta"]}
  }
}
```

and prints `Task <id> saved.` (`--json` prints `{"id": "<id>"}`).

Good to know:

- **`scheduler save` saves an email campaign** (`task.type` is always
  `EmailCampaign`); `scheduler save code`, `scheduler save workflow` and
  `scheduler save webhook` save the Code, Workflow and Webhook call tasks
  (below). SMS, push and marketplace-function tasks have no command yet (the
  SDKs save them).
- **`--cron` has 5 fields** — minute, hour, day of month, month, day of week —
  and runs in **UTC**. The CLI checks the field count before it sends anything;
  the gateway checks the rest. Quote it: `--cron "0 9 * * 1"`.
- **`--execution-identity`** says who the task runs as: a service user id from
  `norbix identities list`, or `default` for the project default.
- **`--initiator`** is the user the task is attributed to: it fills the `Initiator.User` tokens and
  gives no rights. Leave it out and it is you when you are a project user; signed in as an AI service
  user, it is the task's run-as identity (`--execution-identity`, else the project default). If set, it
  is yourself (`norbix whoami`) or a service user of this project.
- **`--id` replaces the task**: send every flag again — a flag you leave out is
  not kept from the stored task.
- **`--enabled` is the default**; `--no-enabled` saves the task switched off.
  `--stop-on-error` switches the task off after a run fails.
- **The campaign flags** are the ones of `norbix email campaign create`
  (see [email.md](email.md)): `--audience all-users | users | account-users |
  emails | collection` with `--role`, `--tag`, `--user`, `--email`, `--cc`,
  `--bcc`, `--one-each`, `--schema`, `--field`, `--field-type`, plus
  `--integration`, `--validation-integration`, `--language`, `--notes`,
  `--token key=value`. There is no `--at`: the cron decides when it sends.
- **`--integration` is required** — the e-mail provider every run sends
  through (list them with `norbix email integrations`). The server never
  falls back to the project default: a task without one would fail each time
  it fires (`CM-ERRORS-INTEGRATIONS-003`).
- **Languages come from Project settings**: the template must have a
  translation for every project language (`CM-ERRORS-LANGUAGES-004`), and
  `--language` (send everything in one language) must be one of the project's
  languages (`CM-ERRORS-LANGUAGES-003`). Without `--language` each recipient
  gets their own language, else the project default. Both are checked again
  each time the task fires — Project settings may change in between.
- **`--on-behalf-of <userId>`** sends each run on behalf of another project
  user (`task.campaign.initiatorId`; their details fill the
  `Initiator.User.*` tokens). Without it, the `--initiator` stands in.
- **`--database-integration`** goes on the task (`task.databaseIntegrationId`);
  without it the project default is used when the task fires.
- **`--config`** (a JSON object, `@file.json`, or `-` for stdin) is merged into
  `task.campaign` for any field the flags do not cover; a flag you pass wins
  over the same key in `--config`.

## A "Code call" task

```bash
# Every night at 02:00 UTC, call nightly-report (alias live) through the Lambda integration, fire and forget.
norbix scheduler save code --name "Nightly report" --cron "0 2 * * *" \
  --integration int_lambda --function nightly-report --qualifier live --async --yes
```

sends

```json
{
  "name": "Nightly report",
  "cron": "0 2 * * *",
  "isEnabled": true,
  "stopOnError": false,
  "task": {
    "type": "CodeFunctionalCall",
    "functionRef": {"integrationId": "int_lambda", "functionId": "nightly-report", "qualifier": "live"},
    "invocationType": "Async"
  }
}
```

Each fire sends the function one event envelope (`event` =
`scheduler.task.fired`, the task under `data.task`). Without `--async` the
call waits for the result (`Sync`). `--config` (a JSON object, `@file` or `-`)
is handed to the function as JSON text; map each `@Model.X` binding in it with
`--token key=value`. The initiator needs `code:execute` on the integration,
or the save is refused (`CM-ERRORS-SCHEDULER-012`). `norbix code functions
--integration <id>` lists what an integration may call.

## A "Workflow call" task

```bash
# Every Monday at 08:00 UTC, start the weekly report workflow with two request values.
norbix scheduler save workflow --name "Weekly report" --cron "0 8 * * 1" \
  --workflow wf_3kQ9mZ2vXc8LpR4wT7yH1n --payload period=week --payload channel=email --yes
```

sends `"task": {"type": "WorkflowCall", "workflowRef": "wf_3kQ9mZ2vXc8LpR4wT7yH1n",
"payload": {"period": "week", "channel": "email"}}`. The values are strings and
fill the run's `@Model.Request.*`. `--payload` also takes a JSON object,
inline or `@payload.json` (numbers and true / false are sent as text; a
nested object or list is refused), and the main command takes the same flags:
`norbix scheduler save --name "Weekly report" --cron "0 8 * * 1" --workflow
wf_3kQ9mZ2vXc8LpR4wT7yH1n --payload @payload.json --yes`. The run acts as the workflow's own
execution identity and has `source` `scheduler`; the initiator only needs
`code:execute` on the workflow. The workflow must exist in the task's
environment (`CM-ERRORS-WORKFLOWS-002`). Follow the runs with `norbix code
workflows runs <wf_…>`.

## A "Webhook call" task

```bash
# Every night at 02:00 UTC, call the cleanup endpoint with one value.
norbix scheduler save webhook --name "Nightly cleanup call" --cron "0 2 * * *" \
  --destination whd_6MNOZWyAljFQ0jygfIZcGW --payload job=cleanup --yes
```

sends `"task": {"type": "WebhookCall", "destinationId": "whd_6MNOZWyAljFQ0jygfIZcGW",
"payload": {"job": "cleanup"}}`. At every fire Norbix POSTs the signed webhook
envelope (event `scheduler.task.fired`, `data` = `{ task: { taskId, name,
firedAt }, payload }`) to that destination — the address, extra headers and
signing secret are the destination's (`norbix webhooks show`). The destination
does not have to subscribe to any event. A call that answers 5xx, 408, 429 or
does not answer is tried 5 times over about 40 minutes; a 4xx is not tried
again. A missing destination is refused (`CM-ERRORS-INTEGRATIONS-012`). The
receiver's answer is in `norbix scheduler runs <id>` (below).

## Run history

```bash
norbix scheduler runs tsk_456            # the last 10 runs
norbix scheduler runs tsk_456 --take 50 --json
```

prints

```text
WHEN (UTC)            OUTCOME  REASON      RAN AS                   DETAIL
2026-11-13T09:00:00Z  Failed   run-failed  Project tasks (default)  function timed out
2026-11-12T09:00:00Z  Fired
```

A "Webhook call" task adds an `ANSWER` column — the receiver's status on the
latest try of each run: `202 delivered`, `503 try 1 of 5, next 12:44:30Z`,
`404 refused` (the run is then `Failed`, reason `webhook-refused`), or
`500 not delivered after 5 tries` (`webhook-not-delivered`). `--json` has the
answer's body too (the first 500 characters).
