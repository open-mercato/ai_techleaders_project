# Checkpoint 1 — Phase 1 (Steps 1.1–1.3)

**When:** 2026-10-08T12:26:36Z
**Steps:** 1.1–1.3 (`232b265`..`561129e`)
**Touched areas:** `packages/db` (InvitationBatch entity, Invitation.batch FK, migration + snapshot), `packages/core` (InvitationService batches, report, D18 stop), `scripts/invite.ts`, integration fixtures/tests that create invitations.

| Check | Result | Notes |
|---|---|---|
| `npm run typecheck` | ✅ pass | includes `tests/integration` |
| `npm run lint` | ✅ pass | 0 errors; 1 pre-existing warning in `prototypes/devmentor-journey/LandingScreen.tsx` (not touched) |
| `npm run test:unit:coverage` | ✅ pass | 243 files, 2682 tests; per-file 100% gate holds with the new `coverage.include` entries |
| Migration up/down on PostgreSQL | ⏭️ skipped locally | Docker socket permission denied on this machine; `tests/integration/migrations.integration.test.ts` gained a backfill/rollback case and the "matches the complete entity model" drift check — both run in CI |
| Integration (concurrency) | ⏭️ skipped locally | same reason; `invitations-concurrency.integration.test.ts` now races two creates for the last seat (batch-row lock) — CI |
| UI verification | ⏭️ n/a | no UI touched in this window |

Decisions: `invitationsStopped` landed in Step 1.2 (its stop check needs it) rather than 1.3; `npm run invite -- create` retirement landed in 1.1 because the FK change breaks the old path in the same commit.
