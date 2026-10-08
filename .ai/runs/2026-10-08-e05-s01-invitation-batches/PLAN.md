# Plan — E05-S01: invitation batches of 20 and the two-week publish report (#30)

**Source spec:** `.ai/specs/2026-10-06-operator.md` (story E05-S01 only; S02 #31 and S03 #32 ship on their own PRs)
**Branch:** `feat/e05-s01-invitation-batches` → PR against `master`
**Refs:** #30 (epic #11)

## Tasks

> Authoritative status table. `Status` is one of `todo` or `done`. On landing a Step, flip `Status` to `done` and fill the `Commit` column with the short SHA. The first row whose `Status` is not `done` is the resume point for `om-auto-continue-pr-loop`. Step ids and `Exec` cells are immutable once the plan is committed — per-Step commits touch only `Status` and `Commit`.

| Phase | Step | Title | Exec | Status | Commit |
|-------|------|-------|------|--------|--------|
| 1 | 1.1 | `InvitationBatch` entity, `Invitation.batch` FK, migration `invitation-batches` | inline | done | 232b265 |
| 1 | 1.2 | `openBatch` / `createInBatch` (cap, lock, stop check, best-effort mail) + script `create` retirement | inline | done | 0a941a8 |
| 1 | 1.3 | `report` and `invitationsStopped` (D18 rule) | inline | done | 561129e |
| 2 | 2.1 | `invitation-create.schema.ts` + operator invitation routes | inline | done | 712ee0e |
| 3 | 3.1 | `/admin/invitations` page + client panel, nav link `Invitations` | inline | done | ff893ff |
| 3 | 3.2 | Integration scenario + integration fixture updates | inline | done | 6c85c85 |
| 1 | 1.2-review-fix | `openBatch` reads the newest batch with `find` + `limit` (MikroORM refuses an empty-`where` `findOne`) | inline | done | 7881f63 |
| 3 | 3.3 | Docs: README script line, `BACKWARD_COMPATIBILITY.md` notes | inline | done | d6a81f2 |
| 3 | 3.1-review-fix | `workspace-shell.test.tsx` expects the `Invitations` link | inline | done | 2cad68e |
| 1 | 1.3-review-fix | Review: batch 0 closed, newest-batch-only creates, open only when full, no resend of a recorded test-batch row, slots counted from acceptance | inline | done | 1b8f9b9 |

## Goal

Move invitation creation into the product behind batches of 20 (R17), report per batch who
published a slot within two weeks of accepting (D18), and enforce the D18 stop rule in the
service and the UI — spec story S01, implementation-plan items 1–12.

## Scope

- `packages/db`: `InvitationBatch` entity, `Invitation.batch` → required FK, migration + snapshot.
- `packages/core`: `InvitationService.openBatch/createInBatch/listBatches/report/invitationsStopped`,
  `INVITATION_BATCH_SIZE`, validator `invitations/invitation-create.schema.ts`.
- `packages/app`: `/api/operator/invitation-batches`, `/api/operator/invitations`,
  `/admin/invitations`, nav link.
- `scripts/invite.ts`: `create` refuses with a pointer to `/admin/invitations`.
- Integration fixtures/tests that create invitations.

## Non-goals

Revoke/resend UI, bulk entry, lifting the stop in-product (`resumedAt` by hand), a real mail
transport, S02 platform settings, S03 disputes.

## Implementation Plan

### Phase 1 — batch model, service rules, script retirement

- **1.1 `InvitationBatch` entity, `Invitation.batch` FK, migration `invitation-batches`** —
  entity under `entities/invitations/`, registered in the index; `Invitation.batch` becomes a
  required `manyToOne(InvitationBatch)` with `restrict`; hand-written migration (create table,
  conditional batch-0 backfill, `batch_id` not-null FK, drop old column; `down` restores the
  nullable string column) + snapshot + migration/entity tests. `InvitationService.create` gains
  an internal batch parameter only as far as needed to compile (the old `batch?: string` input is dropped).
- **1.2 `openBatch` / `createInBatch` + script `create` retirement** — operator-only, batch row
  `PESSIMISTIC_WRITE`, revoked rows keep their seat, 21st refused, stop check, post-commit
  best-effort mail → `emailSent`; `scripts/invite.ts create` exits non-zero with a pointer.
- **1.3 `report` and `invitationsStopped`** — per-row state/published verdict, counts, the
  test-batch designation (lowest batch with ≥ 20 rows), decided/stop predicate, `resumedAt`.

### Phase 2 — operator API

- **2.1 `invitation-create.schema.ts` + operator invitation routes** — `GET/POST
  /api/operator/invitation-batches`, `GET/POST /api/operator/invitations` with route tests.

### Phase 3 — operator screen

- **3.1 `/admin/invitations` page + client panel, nav link `Invitations`** — stop banner, per
  batch summary + report table, invite `CrudForm` on the newest batch with a free seat, open
  batch action, link-once panel; guard-branch and UI-state tests.
- **3.2 Integration scenario + integration fixture updates** — operator opens batch 1, invites,
  sees the link panel and "1 of 20"; mentor refused on page and API.
- **1.2-review-fix `openBatch` reads the newest batch with `find` + `limit` (MikroORM refuses an empty-`where` `findOne`)** —
  found by the local API smoke run against real PostgreSQL; the unit fake now refuses an
  empty-`where` `findOne` too.
- **3.1-review-fix `workspace-shell.test.tsx` expects the `Invitations` link** — the
  final gate found the second nav expectation Step 3.1 missed.
- **1.3-review-fix Review: batch 0 closed, newest-batch-only creates, open only when full, no resend of a recorded test-batch row, slots counted from acceptance** —
  the `om-auto-review-pr` majors (D18 designation could be moved or undone) and minors 3/6.
- **3.3 Docs** — README script description, `BACKWARD_COMPATIBILITY.md` breaking notes.

## Risks

- `risk-high`: creates the links that grant `mentor`, and enforces a product-stopping rule.
- Breaking: §5 `npm run invite -- create` removed; §3 `invitations.batch` column swap (free-text
  labels are dropped — nothing reads them).
- No Docker/Chrome on this machine: the migration and the integration scenario are proven by CI
  only (`integration-evidence-<run-id>` artifact).

## External References

None (`--skill-url` not passed).
