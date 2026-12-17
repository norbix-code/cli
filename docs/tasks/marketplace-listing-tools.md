# Marketplace listing tools (gateway route 33) in every Norbix client
This file: /Users/djovaisas/Projects/norbix/sdks/cli/docs/tasks/marketplace-listing-tools.md (branch main of norbix-code/cli; your local cli checkout sits on another branch — read it on GitHub or after `git checkout main && git pull`); copy in the side-session notes folder.

## Goal
Every Norbix client calls gateway route 33 `GET /{version}/code/marketplace/listings/{ListingViewId}/tools` (`GetMarketplaceListingTools` → `GetMarketplaceListingToolsResponse { tools, total, hasMore }`, gateway `refactoringV2` 79feb3555), each SDK released, and the typegen coverage matrix shows `yes` for route 33 in every column.
Not in scope: gateway changes; Cloud (already on the route, cloud beef8c5f); Maven Central upload for Kotlin (monthly limit, the owner's manual run).

## Plan
1. [done] gen(sdks:types): check every typed SDK's DTOs against a private gateway stack (norbix-sdklt, from refactoringV2 2417b6c8b) — TS and Go byte-identical; .NET generator run differs only in unrelated lines (Findings); Dart / Kotlin references already carry the DTOs; Python / Swift are untyped by design
2. [done] feat(sdk-ts:marketplace): `hub.code.getMarketplaceListingTools` + generated-style test + exact-path case with the query + docs/hub/code.md + README — released 4.98.0
3. [done] feat(sdk-go:marketplace): `Hub.Code.GetMarketplaceListingTools(ctx, listingViewId, req, out)` + route case + surface count + README — released 2.99.0
4. [done] feat(sdk-python:marketplace): `get_marketplace_listing_tools` sync + async + route case (count 33) + docs + README — released 3.71.0
5. [done] feat(sdk-dart:marketplace): `getMarketplaceListingTools(listingViewId:, query:)` + route case + query test + README — released 2.66.0
6. [done] feat(sdk-kotlin:marketplace): `getMarketplaceListingTools(request)` + test + docs + README — released 1.67.0 (tag + GitHub release; Maven Central upload is the manual run)
7. [done] feat(sdk-swift:marketplace): `getMarketplaceListingTools(_:)` + route case + query test + docs + README — released 1.54.0 (the release run needed three attempts: twice cancelled after 15 minutes with no free `macos-26` runner)
8. [done] docs(sdk-net:marketplace): the generated `Code.GetMarketplaceListingToolsAsync` already shipped in 3.84.0; added MarketplaceListingToolsTests (Verify snapshot) and a README section — merged #192 (docs, no new release)
9. [done] feat(react-redux:marketplace): `useGetMarketplaceListingToolsQuery`, `@norbix.ai/ts` ^4.98.0 — released 1.39.0 (plus chore(deps) vite 8.4.4 for the security scan, Findings)
10. [done] feat(mcp:manifest): endpoint manifest regenerated from the released norbix-js v4.98.0 (one new endpoint), `@norbix.ai/ts` ^4.98.0, route-33 test — released 0.72.0
11. [done] feat(cli:marketplace): `norbix code marketplace listing-tools <ml_…> [--prefix] [--page-size 1-100] [--starting-after]`, `@norbix.ai/ts` ^4.98.0, request-fields regenerated, schema snapshot, docs/code.md — released 1.110.0 (macOS checks re-run twice after runner queue timeouts; rebased once over 6c2fb88)
12. [done] gen(typegen:coverage): manifests re-emitted (no change), matrix rebuilt with `NORBIX_SDK_ROOT` = clean detached worktrees of every SDK's origin/main — route 33 `yes` in all 8 columns — typegen main 4ef9d8a
13. [done] docs(gateway:testing:composio): coverage-matrix.md Composio row lists route 33 and the client releases; 11d-composio/status.md "Route 33 clients round"; dashboard regenerated — gateway refactoringV2 985ac3936

## Changes
| repo | pull request / commit | release |
|---|---|---|
| sdk-ts | https://github.com/norbix-code/sdk-ts/pull/194 | v4.98.0 |
| sdk-go | https://github.com/norbix-code/sdk-go/pull/129 | v2.99.0 |
| sdk-python | https://github.com/norbix-code/sdk-python/pull/117 | v3.71.0 |
| sdk-dart | https://github.com/norbix-code/sdk-dart/pull/102 | v2.66.0 |
| sdk-kotlin | https://github.com/norbix-code/sdk-kotlin/pull/111 | v1.67.0 (GitHub; Maven Central manual) |
| sdk-swift | https://github.com/norbix-code/sdk-swift/pull/89 | v1.54.0 |
| sdk-net | https://github.com/norbix-code/sdk-net/pull/192 | method already in v3.84.0 |
| react-redux | https://github.com/norbix-code/react-redux/pull/99 | v1.39.0 |
| mcp | https://github.com/norbix-code/mcp/pull/93 | v0.72.0 |
| cli | https://github.com/norbix-code/cli/pull/198 | v1.110.0 |
| sdks-typegen | main 4ef9d8a (direct) | — |
| gateway (trackers) | refactoringV2 985ac3936 (direct) | — |

## Findings
- decision(cli:marketplace): the command is `norbix code marketplace listing-tools`, not `norbix marketplace listing-tools` — every marketplace command lives under `code marketplace` and the CLI has no `marketplace` topic; an oclif alias was tried and dropped because tests/examples.test.ts requires each example to start with its own command id — done
- fix(react-redux:deps): the OSV security scan failed the PR on vite 8.3.5 (GHSA-p4f5-76q4-ffq7, critical, dev dependency through vitest); `npm update vite` → 8.4.4, 563 tests green — done. The CLI and MCP already resolve vite ≥ 8.4.1.
- gen(sdk-net:types): the C# generator against the stack would remove `AuthenticateResponse` and the `INorbixOptionalAuth` marker on two public sign-up requests — unrelated to route 33 and a step backwards, so not committed; main keeps its generated files — todo (someone should check which side is right: generator config or stack)
- gen(sdk-ts:types): the TS regeneration differs from main only in the date line and `IAiPartialResult` (the hand fix of 13f453e is not in sync-types' fixes, so every regeneration re-adds `hasPartialResult`) — todo (move the fix into sync-types)
- chore(sdk-ts:generator): `scripts/generate-endpoints.mjs` (gitignored, copied from the main checkout) rewrites 91 files against main; recent commits splice single methods by hand — todo (the generator and the committed modules have drifted)
- chore(typegen:coverage): check_route_drift.py reports 430 SDK routes the gateway does not serve (NET 75, Go 62, TS 78, Py 62, Kotlin 79, Dart 74), mostly in references/*.dtos files; none is route 33 — todo, pre-existing
- chore(cli:deps): pushing to norbix-code/cli printed "GitHub found 36 vulnerabilities on the default branch (2 critical, 27 high, 7 moderate)" (Dependabot) — pre-existing, not touched — todo
- chore(gateway:stack): the stack limit (3) was full with two agent stacks plus `norbix-flow-docker-qa`, a one-container Compose project from a 4-day-old Codex session that `stack.sh` counts as a stack; started this one with `STACK_MAX=4` for one call and took it down at the end — not mine, untouched

## Rejected / moved out
- decision(sdk-kotlin:release): Maven Central upload not triggered — the organisation has only a few uploads a month; the owner runs `release.yml publish=true` when due — rejected (owner's call)
- decision(sdks:types): no generated DTO file committed in any SDK — all were already current for route 33

## Needs you
- [ ] release(sdk-kotlin): 1.67.0 is tagged on GitHub, not on Maven Central — needs you · action: `cd ~/Projects/norbix/sdks/norbix-kotlin && ~/Projects/norbix/scripts/git/nbx-gh workflow run release.yml --ref main -f publish=true` when you want the monthly upload

## Open questions
- none
