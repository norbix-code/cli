# `norbix push`

Manage push notifications from the terminal. Every push endpoint has a command.

Every command is covered by `tests/push-routes.test.ts`, which runs it through
the real SDK with `fetch` replaced and checks the verb and path it sends (so a
wrong route token fails a test). `tests/push.test.ts` and
`tests/push-existing.test.ts` also check the request fields. No test contacts a
push provider; the only provider a test saves is **Sandbox** (API value `Fake`).

All paths below are under `/{version}/notifications/push`.

## Module

| command | what it does | endpoint |
|---|---|---|
| `norbix push enable` | turn the push module on | `PUT /enable` |
| `norbix push disable [--yes]` | turn the push module off | `PUT /disable` |
| `norbix push disable-dependencies` | list what still depends on push — check before `disable` | `GET /disable-dependencies` |
| `norbix push settings [--id <id>]` | show the project push settings | `GET /settings` |

## Integrations

| command | what it does | endpoint |
|---|---|---|
| `norbix push integrations [--page-size <n>] [--after <cursor>]` | list the integrations | `GET /integrations` |
| `norbix push integration <id>` | show one integration | `GET /integrations/{id}` |
| `norbix push integration save --provider <p> [--name <n>] [--id <id>] [--disabled] [--config <json>]` | create or update an integration | `POST /integrations` |
| `norbix push integration enable <id>` | turn it on | `PUT /integrations/{Id}/enable` |
| `norbix push integration disable <id>` | turn it off | `PUT /integrations/{Id}/disable` |
| `norbix push integration default <id>` | make it the project default | `PUT /integrations/{Id}/default` |
| `norbix push integration delete <id> [--yes]` | delete it | `DELETE /integrations/{Id}` |
| `norbix push integration test --integration <id> [--token <t>] [--family <f>]` | send a test push | `POST /integrations/test` |
| `norbix push integration confirm-delivery <id>` | confirm the test push reached a person | `POST /integrations/confirm-human-delivery` |

`--provider` is one of `Sandbox`, `AppleApns`, `AndroidFirebase`, `SafariPush`,
`ChromeWeb`, `FirefoxWeb`, `EdgeWeb`, `ChromePush`. **Sandbox** (sent to the API as `Fake`) needs nothing else:
it accepts every send and contacts no push service, so nothing reaches a real
device — use it while you develop. The real providers need their credentials:
put the provider-specific fields in `--config` as a JSON object (inline,
`@file.json`, or `-` for stdin).

```bash
norbix push integration save --provider Sandbox
norbix push integration save --provider AndroidFirebase --name Android --config @firebase.json
norbix push integration test --integration int_123 --token dGVzdA== --family Ios
norbix push integration confirm-delivery int_123
```

## Devices

| command | what it does | endpoint |
|---|---|---|
| `norbix push device register --user <id> --token <t> --os <os>` | register a device for a user | `POST /devices` |
| `norbix push devices` | list the registered devices | `GET /devices` |
| `norbix push device <id>` | show one device and its owner | `GET /devices/{id}` |
| `norbix push device delete <id>` | delete any user's device (admin, `push:delete`); asks first, or `--yes` | `DELETE /devices/{Id}` |

A device always belongs to a user, so `--user` is required on register. `--os`
is the operating system the token came from; the backend uses it to pick a
provider.

```bash
norbix push device register --user usr_123 --token dGVzdA== --os iOS --model "iPhone 15"
```

`push devices` narrows with `--user`, `--token` (the provider token) and
`--platform` (`ios`, `android`, `chrome`, `safari`, `expo`); a word outside
that list is refused rather than answered with an empty list.
`--integration <int_…>` keeps only the devices that push integration can
deliver to (its platform and token kind). A test or campaign with a device
that does not fit is refused with `CM-ERRORS-PUSH-020`.

```bash
norbix push devices --platform ios
norbix push device pnd_123
```

`push device delete` removes a device from whichever user holds it — a stale
handset, or a test device of another user. It works in the `--env` environment
(the device must be there), needs a hub with gateway N48 (an older hub answers
405 and the command says so), and calls the route directly until the SDK knows
it. A user removes their own device from the app, through the data API.

```bash
norbix push device delete pnd_123 --env TEST --yes
```

Devices are stored inside their user, so a page is a page of **users** and
carries every matching device those users hold. Follow `hasMore` rather than
stopping at the first short page.

## Templates

| command | what it does | endpoint |
|---|---|---|
| `norbix push templates [--archived]` | list templates | `GET /templates` |
| `norbix push template <id>` | show one template | `GET /templates/{id}` |
| `norbix push template create --name <n> (--title <t> --body <b> \| --translations <json>)` | create a template | `POST /templates` |
| `norbix push template update <id> --name <n> (--title <t> --body <b> \| --translations <json>)` | replace a template | `PUT /templates` |
| `norbix push template tokens <id>` | list the tokens the template uses | `GET /templates/{id}/tokens` |
| `norbix push template render --code <razor> [--token key=value]... [--preview]` | render one field with token values | `POST /templates/render` |
| `norbix push archive <id>` | archive a template | `PUT /templates/{Id}/archive` |
| `norbix push unarchive <id>` | restore an archived template | `PUT /templates/{Id}/unarchive` |
| `norbix push clone <id>` | copy a template; prints the new copy's id (`--json`: `{"id": "…"}`) | `POST /templates/{Id}/clone` |
| `norbix push delete <id> [--yes]` | delete a template | `DELETE /templates/{Id}` |

`create` and `update` also take `--description`, `--channel`
(`Transactional` · `Marketing` · `System`, default `Transactional`) and `--tag`
(repeat for several). For one language use `--title` and `--body` (plus
`--language`, default `en`). For several, pass `--translations` with a JSON
array of `{"language": "en", "content": {"title": "…", "body": "…"}}` (inline,
`@file.json`, or `-`). `update` sends the whole template, so include every
language you want to keep.

```bash
norbix push template create --name Welcome --title "Hi @Model.Name" --body "Thanks for joining"
norbix push template tokens tpl_123
norbix push template render --code "Hi @Model.Name" --token Name=Ada
```

## Campaigns

| command | what it does | endpoint |
|---|---|---|
| `norbix push campaigns [--page-size <n>] [--after <cursor>]` | list campaigns | `GET /campaigns` |
| `norbix push campaign <id>` | show a campaign | `GET /campaigns/{id}` |
| `norbix push campaign <id> --stats` | show its delivery statistics instead | `GET /campaigns/{id}/stats` |
| `norbix push campaign create --template <id> --integration <id> --audience <a> …` | create (and send or schedule) a campaign | `POST /campaigns` |
| `norbix push campaign audience-count --audience <a> …` | count the devices an audience would reach — same audience flags as `create`, no template or provider, nothing is sent | `POST /campaigns/audience-count` |
| `norbix push campaign delete <id> [--yes]` | delete a campaign | `DELETE /campaigns/{Id}` |
| `norbix push stop <id> [--yes]` | stop a running campaign | `POST /campaigns/{Id}/stop` |
| `norbix push campaign batches <id>` | list its send batches | `GET /campaigns/{id}/batches` |
| `norbix push campaign batch <id> <batchId>` | list the notifications in a batch | `GET /campaigns/{id}/batches/{batchId}` |
| `norbix push campaign batch <id> <batchId> <notificationId>` | show one notification in a batch | `GET /campaigns/{id}/batches/{batchId}/{notificationId}` |
| `norbix push campaign messages <id> [--batch <batchId>]` | list the messages it sent | `GET /campaigns/{campaignId}/messages` |
| `norbix push campaign message <id> <messageId> --batch <batchId>` | show one message (same as `campaign batch <id> <batchId> <messageId>`) | `GET /campaigns/{id}/batches/{batchId}/{notificationId}` |

### Delivery state, attempts and retrying the failed recipients (gateway 2.3.9)

Every recipient row of a campaign carries `state` (`Pending`, `Sending`,
`Retrying`, `Accepted`, `Failed`, `Blocked`, `Cancelled`), `attempts[]` (one
per send: outcome, failure class `Transient` / `Permanent` / `Unknown` /
`Ambiguous`, error, trigger `Initial` / `AutoRetry` / `ManualRetry`) and
`deliveryEvents[]` (what the provider reported afterwards). The statistics
carry `failedRetryable` and `cancelled`. In human output the gateway's `Completed`
reads **Accepted** (the provider took the message); `--json` shows the values
as the gateway sends them.

An attempt the send gates stopped has the outcome `Blocked`; `notifications` prints
`last attempt Blocked`. `retry-failed` prints the rows left out under `Skipped`, and
under `Stopped by the send gates` the `skipped` keys `optedOut`, `compliance` and
`undeliverable`: those people count in `selected`, and the keys reach the stored answer
later, so a repeat with the same `--key` shows them. `<channel> campaign <id> --stats`
prints `Blocked`, `Removed` and `In progress` too.

| Command | What it does | Endpoint |
|---|---|---|
| `norbix push notifications <id> [--state failed]` | every recipient row across all batches, `--state` filtered here (no hub filter) | `GET /campaigns/{id}/batches` + `GET /notifications/push/campaigns/{campaignId}/messages` per batch |
| `norbix push retry-failed <id> --key <k> [--notification <id>…] [--category Transient\|Permanent\|Unknown…] [--include-ambiguous] [--dry-run]` | send the failed recipients again (never an accepted one); `--key` is your idempotency key — the same key again replays the first answer and sends nothing; `--include-ambiguous` also retries timeouts and **may send a duplicate** (the answer's `warning` says so) | `POST /campaigns/{Id}/retry-failed` |

```bash
norbix push notifications cmp_123 --state failed --json
norbix push retry-failed cmp_123 --key nightly-1
norbix push retry-failed cmp_123 --key nightly-2 --category Transient --category Unknown
```

Non-PROD environments with the Sandbox provider fail on purpose for magic
recipients (tokens `sandbox-fail-transient-2`, `sandbox-fail-permanent`, `sandbox-fail-timeout`; for push "Accepted" is terminal — no delivery events), so the retry flow can be rehearsed without a real provider.
| `norbix push preview <hash>` (or `--hash <hash>`) | render the title, body and subtitle behind a preview link | `GET /preview` |

`--audience` decides who receives the campaign:

| `--audience` | recipients | flags |
|---|---|---|
| `all-users` | every user | narrow with `--role`, `--tag` |
| `users` | the named users | `--user` (repeat) |
| `account-users` | the named account users | `--user` (repeat) |
| `collection` | users referenced by a field in a collection | `--schema`, `--field` (repeat), `--field-type User\|Email`, `--role` |
| `devices` | raw device tokens | `--device <token>:<family>` (repeat; family is `Ios`, `Android`, `Chrome`, `Safari` or `Expo`) |

**`--integration` is required** — it names the push provider the campaign sends
through (list them with `norbix push integrations`). The server never falls back
to the project default and refuses a campaign without one
(`CM-ERRORS-INTEGRATIONS-003`). Languages come from Project settings: the
template must have a translation for every project language
(`CM-ERRORS-LANGUAGES-004`), and `--language` (send everything in one language)
must be one of the project's languages (`CM-ERRORS-LANGUAGES-003`). Without
`--language` each recipient gets their own language, else the project default.
`--initiator <userId>` sends on behalf of another project user — their details
fill the `Initiator.User.*` tokens (default: you).

Other `create` flags: `--language`, `--initiator`, `--notes`, `--at` (send later — ISO 8601 date-time
or Unix seconds; without it the campaign is sent right away), `--token
key=value` (repeat), `--database-integration`, and `--config` for any other
campaign field as a JSON object.

```bash
norbix push campaign create --template tpl_123 --integration int_123 --audience all-users --tag beta
norbix push campaign create --template tpl_123 --integration int_123 --audience devices --device dGVzdA==:Ios --at 2026-10-01T09:00:00Z
norbix push campaign batches cmp_123
```

`push preview` takes the opaque hash the backend puts in a preview link — you
cannot build it yourself, so copy it out of the link.

The signed link is the key: `push preview` needs **no login and no project**
(the default endpoints still need `--region`). When you are logged in, your
session is still sent. A `401` means the link is invalid or expired.

```sh
norbix push preview --hash 8f2a91c4... --region nb-eu-germany
```

> Calling it with no login at all needs a `@norbix.ai/ts` release that has the
> `'optional'` auth scope on the preview methods. With `@norbix.ai/ts` 2.1.0 the
> SDK still answers `NORBIX_NOT_AUTHENTICATED` when there is no login.

## Known backend gaps

These are still true on the backend (tracked in the push campaign's
`issues.md`); the CLI cannot work around them:

- **No "respect the recipient's time zone" option** for `push campaign
  create`: the gateway's push campaign request has no field for it and the
  Hub always stores `null` (**P2i**). A scheduled push goes out at the same
  moment for everyone.

Fixed since the first version of this page, and now working from the CLI:
`push campaign delete` (P2h), `push device register` (P2g) and
`push campaign message` (N3). The managed Norbix app pairing command
(`push integration app-request`) was removed with its gateway route, which
never worked (N4); pairing will come back as its own feature.
