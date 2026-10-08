# Plan — E05-S02: price bounds and the platform fee as a stored setting (#31)

**Source spec:** `.ai/specs/2026-10-06-operator.md` (story E05-S02 only; S01 is PR #91, S03 #32 ships separately)
**Branch:** `feat/e05-s02-platform-settings` → PR against `master`
**Refs:** #31 (epic #11)

## Tasks

> Authoritative status table. `Status` is one of `todo` or `done`. On landing a Step, flip `Status` to `done` and fill the `Commit` column with the short SHA. The first row whose `Status` is not `done` is the resume point for `om-auto-continue-pr-loop`. Step ids and `Exec` cells are immutable once the plan is committed — per-Step commits touch only `Status` and `Commit`.

| Phase | Step | Title | Exec | Status | Commit |
|-------|------|-------|------|--------|--------|
| 1 | 1.1 | `PlatformSettings` single-row entity and seeded migration `platform-settings` | inline | done | 2c37e01 |
| 1 | 1.2 | Row-backed async `PlatformSettingsService` (`get`, `update`, `details`) + update schema + every consumer awaited | inline | done | 1645c0a |
| 1 | 1.3 | `MentorProfileService.listOutOfBounds` | inline | done | 6dceb3b |
| 2 | 2.1 | `GET`/`PUT /api/operator/settings` | inline | done | ffef691 |
| 2 | 2.2 | `/admin/settings` page + client, nav link `Settings` | inline | done | 0a2bfc5 |
| 2 | 2.3 | Integration scenario + migration integration check | inline | done | 2e1f171 |
| 2 | 2.4 | Docs: `BACKWARD_COMPATIBILITY.md` §3/§4, `docs/DEVELOPMENT.md` | inline | done | cc78e90 |
| 2 | 2.2-review-fix | Review: webhook reads the policy before its transaction, BC §2 describes the async scoped API, stale "saved" retracted | inline | done | b85a3b8 |

## Goal

Move the four price bounds and the platform fee from environment variables into one stored,
operator-editable row behind the existing `PlatformSettingsService` boundary; flag existing
out-of-bounds prices without changing them (R08, R10, D09, D11).

## Scope

- `db`: `PlatformSettings` entity (`entities/operator/`), migration seeded from the compiled-in defaults.
- `core`: `PlatformSettingsService` reads/writes the row (scoped, per-scope memo, 503 when the row is missing/unreadable); `validators/operator/platform-settings-update.schema.ts`; `MentorProfileService`, `PaymentService`, `BookingService` await it; `listOutOfBounds`.
- `app`: `/api/operator/settings`, `/admin/settings`, nav link.

## Non-goals

Making `currency` editable; removing the `PLATFORM_*` env vars (a later §4 PR); per-mentor exceptions; changing E03-S06's fee snapshot.

## Implementation Plan

- **1.1** entity with fixed integer key `1` (CHECK), bound/fee CHECKs, `updatedBy` restricting `users`; migration inserts the one row from `DEFAULT_PLATFORM_PRICE_BOUNDS`, fee 20, PLN; `down` drops the table. Verified on embedded PostgreSQL 17.
- **1.2** `get()` async + memoised per scope; `boundsFor`/`splitFor` async; `update()` operator-only, writes through the memo and records `updatedBy`; `details()` for the screen; schema with whole-PLN integer bounds (`min <= max` per length) and fee 0–100; container lifetime `scoped`; consumers + their tests.
- **1.3** mentors whose current 25/50 price falls outside the given bounds (null prices skipped), operator-only, read-only.
- **2.1** routes via `ownedAction`/`makeOwnedResourceRoute`, `role: 'operator'`.
- **2.2** `CrudForm` (PUT), PLN chip, last-updated line, flagged-mentors `DataTable` + empty state.
- **2.3** operator edits the fee and a later confirmed booking uses it; a seeded out-of-bounds mentor is flagged and unchanged; non-operator refused; migration integration check of the seeded row.
- **2.4** docs.
- **2.2-review-fix Review: webhook reads the policy before its transaction, BC §2 describes the async scoped API, stale "saved" retracted** — `om-auto-review-pr` minors 1–3 (approve verdict).

## Risks

- `risk-high` (money): the fee and bounds govern prices and the split.
- §4: a deployment that customised `PLATFORM_PRICE_BOUNDS` / `PLATFORM_FEE_PERCENT` must re-enter them once on `/admin/settings` — the migration cannot read the app config.
- Every price consumer moves from sync to async; the validation gate is the proof.

## External References

None.
