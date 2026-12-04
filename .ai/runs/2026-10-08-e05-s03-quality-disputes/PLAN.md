# Plan — E05-S03: quality disputes resolved by the operator, no automatic refund (#32)

**Source spec:** `.ai/specs/2026-10-06-operator.md` (story E05-S03 only; S01 is PR #91, S02 is PR #93)
**Branch:** `feat/e05-s03-quality-disputes` → PR against `master`
**Refs:** #32 (epic #11)

## Tasks

> Authoritative status table. `Status` is one of `todo` or `done`. On landing a Step, flip `Status` to `done` and fill the `Commit` column with the short SHA. The first row whose `Status` is not `done` is the resume point for `om-auto-continue-pr-loop`. Step ids and `Exec` cells are immutable once the plan is committed — per-Step commits touch only `Status` and `Commit`.

| Phase | Step | Title | Exec | Status | Commit |
|-------|------|-------|------|--------|--------|
| 1 | 1.1 | `Dispute` entity, migration `disputes` (+ `dispute_resolved` notification kind), fixtures delete disputes first | inline | done | 67eec6b |
| 1 | 1.2 | `DisputeService`, validators, `TextSessionService.getForOperator`, event + notifications | inline | done | 7daa025 |
| 2 | 2.1 | Routes: `/api/disputes` and `/api/operator/disputes[/[id][/resolve]]` | inline | done | c9cf62b |
| 2 | 2.2 | `CrudForm` `fixedValues` + dispute panel on `/sessions/[bookingId]` | inline | done | c73e448 |
| 2 | 2.3 | `/admin/disputes` list, detail with transcript and resolve form, nav link, notification copy | inline | done | 615095e |
| 2 | 2.4 | Integration scenario | inline | done | f5003a7 |
| 2 | 2.5 | Docs: `BACKWARD_COMPATIBILITY.md` (§1, §3, §6, operator transcript read) | inline | done | 56a1582 |
| 2 | 2.3-review-fix | Review: unrendered-key errors shown, reload after a 409, operator dispute history, reason shown to parties, doc comments | inline | done | e4be67b |
| 2 | 2.2-review-fix | CI: raise form collapsed behind a button (session screens assert no textbox), scenario opens the detail by address | inline | done | d28e243 |

## Goal

A party of a started, confirmed session raises a quality dispute; the operator reads the
transcript and records an outcome both parties see and are notified of; the product moves no
money (R09, D10).

## Scope

- `db`: `Dispute` (`entities/disputes/`), partial unique index (one open dispute per booking), resolution-completeness CHECK; notification kind `dispute_resolved`.
- `core`: `DisputeService` (`raise`, `forBooking`, `listOpen`, `getForOperator`, `resolve`) with **no payment-gateway dependency**; `TextSessionService.getForOperator` (documented scoping exception, reachable only through a dispute); `disputes.dispute.resolved` event; `NotificationService.onDisputeResolved`; validators `dispute-create` / `dispute-resolve`.
- `app`: `POST`/`GET /api/disputes`, `GET /api/operator/disputes`, `GET /api/operator/disputes/[id]`, `POST /api/operator/disputes/[id]/resolve`; dispute panel on the session page; `/admin/disputes` + `/admin/disputes/[id]`; nav link `Disputes`.
- `ui`: additive `CrudForm.fixedValues` (values submitted with the form but not rendered as fields).

## Non-goals

Automatic refunds or any gateway call (R09); pausing payouts (Q5); ratings; correcting a recorded outcome in-product.

## Implementation Plan

- **1.1** entity + migration + snapshot; booking-deleting fixtures and `QaSessionSeeder` delete disputes first (disputes restrict bookings).
- **1.2** service rules per the spec: party check (403) before state checks; confirmed + started (409); one open dispute (partial index + 409); operator-only list/detail/resolve; resolve locks the row and refuses a non-open dispute (409); event + both parties notified after commit; zero gateway calls (not a dependency; asserted).
- **2.1** routes with `ownedAction` / `apiHandler`; 400 for a missing `booking` param; 404 detail without a dispute.
- **2.2** `fixedValues` + tests; `DisputePanel` (raise form once started, status and outcome for both parties).
- **2.3** operator screens; `DisputeDetail` from the DS; outcome panel copy "recorded; refunds, if any, are done by hand in Stripe."
- **2.4** mentee raises on a started session; operator sees transcript and resolves; both parties see the outcome; non-party refused; mentor refused to resolve.
- **2.5** docs.
- **2.2-review-fix CI: raise form collapsed behind a button (session screens assert no textbox), scenario opens the detail by address** — four existing scenarios failed on the always-visible textarea.
- **2.3-review-fix Review: unrendered-key errors shown, reload after a 409, operator dispute history, reason shown to parties, doc comments** — `om-auto-review-pr` minors 1–5 and nits (approve verdict).

## Risks

- `risk-medium`: new table, routes, event, and a deliberate operator transcript read (documented).
- Q5 (no payout pause) is a founder default.

## External References

None.
