# CLI support round 2026-12-14
This file: docs/tasks/support-round-2026-12-14.md in norbix-code/cli (branch fix/support-round-2026-12-14; on main once the pull request is merged)

## Goal
Fix five owner-approved support cases (2026-12-14) in the Norbix CLI, failing test first, and release the CLI.
Not in scope: customer replies (the support session sends them), gateway changes (gateway session), echo regions (case 4 part 4).

## Plan
1. [done] fix(cli:auth:sessions): one sign-in per profile — a login with profile b no longer replaces profile a's sign-in; old files keep working   ref: sup_2aFqRiZaQOBwlMLXbPWdeo
2. [done] feat(cli:scheduler:save): `scheduler save --workflow <wf_id> [--payload …]` saves a Workflow call task; --payload takes key=value, a JSON object or @file on both forms   ref: sup_1YUhNvKFSDCCz1LmFKv3em
3. [done] fix(cli:users:policies): `{account}` / `{project}` in a policy document are filled with the account and project; help says real ids or `*`   ref: sup_SJh87mbyHvMAx5qxsY9iL
4. [done] fix(cli:login): `login --profile <new>` already creates the profile (1.97.4) — pinned by a test; hints no longer send people to `norbix configure`   ref: sup_6dKKe7vI255q8ls4q6GNm4 part 1
5. [done] fix(cli:db): get / update / replace / delete take the record id as an argument or as --id   ref: sup_6dKKe7vI255q8ls4q6GNm4 part 2
6. [done] fix(cli:db:schema): `db schema create` says the collection takes records now, checked only after the first publish   ref: sup_6dKKe7vI255q8ls4q6GNm4 part 3
7. [done] feat(cli:db:schema-rules): `db schema rules` lists the 19 allowed form widgets with what each is for   ref: sup_2QpIsnzcUJeneKVzqhaE2I
8. [done] release(cli): pull request shipped with nbx-ship; the Release workflow publishes the next minor version   (1.105.0, norbix-code/cli#189)
9. [done] feat(cli:support): `support close <caseId> [--message]` and `support reopen <caseId> --message`; the case is read first, a status that does not allow the step gets a plain answer and nothing is sent; the SDK already had both calls   ref: sup_6GHjxyB8CJhP3tMhqDMrI8

## Changes
| file (repo-relative, branch) | what changed | step |
|------|--------------|------|
| src/lib/profiles.ts | session key carries a named profile (`<profile>+<hub>@<project>`); `findSession` / `hubSessions` per profile with read-only fall-back to plain files of older CLIs | 1 |
| src/base.ts | context reads the profile's own sign-in; region hint says `norbix config set region` | 1, 4 |
| src/commands/login.ts, logout.ts, profiles.ts | login / pending code / logout / profiles per profile; session records `profile` | 1 |
| src/commands/env/use.ts | unknown-profile hint says `norbix login --profile` | 4 |
| src/lib/scheduler.ts, src/commands/scheduler/save.ts, save/workflow.ts, docs/scheduler.md | `--workflow` on the main command; `parseTaskPayload` (key=value, JSON, @file) | 2 |
| src/lib/membership.ts, src/commands/users/policies/create.ts, update.ts | `fillPolicyPlaceholders`, `POLICY_RESOURCE_HELP` | 3 |
| src/lib/records.ts, src/commands/db/get.ts, delete.ts, update.ts, replace.ts | `recordIdOf`: id as argument or --id | 5 |
| src/commands/db/schema/create.ts | help + after-create note | 6 |
| src/lib/support-case.ts, src/commands/support/close.ts, reopen.ts, tests/support-close-reopen.test.ts, README.md | close / reopen, status checks, gateway codes CM-ERRORS-SUPPORT-002 / 003 / 008 in plain words | 9 |
| src/lib/schema-rules.ts, src/commands/db/schema/rules.ts | `FORM_WIDGETS` (19, from the gateway enum) in text and --json | 7 |
| test/session-per-project.test.ts, test/login.test.ts, test/hosts.test.ts, tests/scheduler-routes.test.ts, tests/membership-routes.test.ts, tests/db-routes.test.ts, tests/schema-rules.test.ts, tests/__snapshots__/schema.test.ts.snap | failing-first tests per case; changed file-name expectations | all |

## Findings
decision(cli:auth:sessions): a plain session file of an older CLI is read in place by every profile, never copied — done
    where: src/lib/profiles.ts `findSession` (branch fix/support-round-2026-12-14)
```csharp
// gateway/src/Application.Layer/Commands/Account/AiOAuth/AiOAuthCommands.cs (refactoringV2) — RefreshAsync
            // An old refresh token again: someone replays it — the whole grant goes.
            if (await store.FindGrantByPreviousRefreshTokenAsync(hash, ct) is { } replayed)
            {
                await store.DeleteGrantAsync(replayed.Id, ct);   // <-- here: a copied session would kill both copies
```
Each device sign-in gets its own grant (`IssueGrantAsync` inserts a new grant, nothing is revoked), so two profiles signed in to the same project stay valid side by side.

decision(cli:db:schema): the owner-approved wording "takes records right away" is right, but records are not checked until the first publish — done
    where: src/commands/db/schema/create.ts `afterCreateNote`
```csharp
// gateway/src/Application.Layer/Commands/Project/Modules/Database/Records/InsertRecordCommand.cs:85-95 (refactoringV2)
        // twin of the dashboard's form validation. Pre-publish inserts are
        // allowed, unstamped and unvalidated.                    // <-- here: no validation before the first publish
        var publishedResult = await schemaVersionResolver.GetLatestPublishedAsync(
            request.ProjectId, request.SchemaName, request.Env, ct);
        if (publishedResult.IsFailed)
            return IdResponse.Error(publishedResult.Errors);

        if (publishedResult.Value is { } published)
```

decision(cli:users:policies): the gateway refuses a literal `{account}`; `*` is accepted and clamped to the caller's tenancy — done
```csharp
// gateway/src/Isidos.CodeMash.Domain/BoundContext/Project/ValueObjects/Membership/Permissions/ResourcePattern.cs — ParseAccount
        if (token == "*") return Result.Ok<AccountId?>(null);
        var parsed = IdUtility.ParseIdToResult(token, IdPrefixes.Account);
        if (parsed.IsFailed || !parsed.Value.HasValue)
            return Result.Fail(new InvalidResourceAccountError(token));   // <-- here: "{account}" ends here
```

## Rejected / moved out
- decision(cli:login): case 4 part 1 needed no new code — `login --profile <new>` creates the profile since 1.97.4 (reporter on 1.97.2); a test pins the reported form — done
- docs(gateway:schema-rules): the gateway's SCHEMA-DESIGN-RULES.md lists 18 widgets (no `array`); the MCP server ships that text through the generated skill pack — follow-up for the gateway, then `npm run sync-skills` in cli and mcp
- decision(templates): no templates change — stagecall / electron / pawbook pass `{account}` / `<account>` to `norbix users policies create/update`, which the CLI now fills (or stops with a clear hint) — done
- docs(codemash-docs:policies): policies/new.md said "The account part must be your real account id"; fixed on local branch docs/policy-resources-wildcard (commit 6d573df), not pushed — the push to the public docs main needs approval — needs you
- chore(cli): the main checkout ~/Projects/norbix/sdks/cli sits on a gone branch with an untracked file — not mine, untouched

## Needs you
- [ ] blocked(codemash-docs:policies): the docs fix is committed locally, not pushed (docs land straight on main) — needs you · action: approve, then run `~/Projects/norbix/scripts/git/nbx-ship --cleanup` in ~/Projects/norbix/worktrees/codemash-docs/fix-policy-resources

## Open questions
(none)
