# Final gate — E05-S01 invitation batches

**When:** 2026-10-08T12:43:31Z
**Head:** `2cad68e` (all Tasks rows `done`; subsumes checkpoint 2 for Steps 2.1–3.3 and the two review-fix Steps)

## validation.commands

| Command | Result | Notes |
|---|---|---|
| `npm run typecheck` | ✅ pass | |
| `npm run lint` | ✅ pass | 0 errors; 1 pre-existing warning in `prototypes/devmentor-journey/LandingScreen.tsx` |
| `npm run test:unit:coverage` (stronger than `npm run test`) | ✅ pass | 248 files, 2717 tests, per-file 100% — first run failed 3 tests in `workspace-shell.test.tsx` (missed nav expectation) → fixed in `3.1-review-fix` |
| `npm run build` | ✅ pass | `/admin/invitations` built as a dynamic route; the client bundle imports only the `validators/*` subpath |

## Database (real PostgreSQL 17.10, no Docker — `embedded-postgres`)

| Check | Result |
|---|---|
| `migration:up` to the pre-batch migration, two legacy rows (`pilot-1` label and `null`), then `migration:up` | ✅ batch `0` created with `created_at` = earliest row, both rows on it, `batch` column gone |
| `migration:down` / `up` with rows | ✅ label column back, empty; batch `0` re-created |
| `down` / `up` with no invitations | ✅ no batch `0` |
| `db:migration:create` with the snapshot removed (introspection) | ✅ "No changes required, schema is up-to-date" — the migration yields exactly the entity model |
| `db:migration:create` against the committed snapshot | ✅ "No changes required" — the hand-written snapshot is a valid diff base (MikroORM's generated DDL matched the hand migration, minus the backfill) |
| `tests/integration/invitations-concurrency.integration.test.ts` (5 tests) via a throwaway vitest config | ✅ pass, incl. the new two-creates-for-the-last-seat race |

## API smoke (built app, `npm run start`, integration env, mock identity/log mailer)

30/30 checks pass (after `1.3-review-fix`; first run 28/28) — `final-gate-artifacts/api-smoke-output.txt`, script `api-smoke.ts.txt`: open batch 1, create (case-normalised), duplicate/already-mentor 409, 422 field errors, report, 400/404, CSRF 403, mentor 403 on all four routes + page redirect, anonymous 401, 20-seat cap with revoked rows keeping seats, open batch 2, D18 stop engages and refuses create + open, `resumed_at` lifts it. Route logs carry ids only (no `/invitation/` link). The first smoke run found the `openBatch` empty-`where` defect → `1.2-review-fix`.

## Integration suite (browser)

⏭️ Not runnable here (no Chrome; Docker socket denied). CI's `Integration tests` job runs it, including the new `TC-INVITE-BATCH-001`; evidence is the run's `integration-evidence-<run-id>` artifact, linked from the PR verification comment.

## Design-system / style pass

No automated DS lint exists in this repo. Manual pass against `Guidelines.mdx` / AGENTS.md rules: action rows right-aligned with the secondary action (`Done`) before the primary (`Copy link`); no dot separators in metadata; technologies as chips (`TechnologyChips`); states as neutral badges; the count line is one string (lesson 2026-10-05). No fixes needed.
