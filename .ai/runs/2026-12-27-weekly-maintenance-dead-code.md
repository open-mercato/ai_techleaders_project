# 2026-12-27 — weekly maintenance, step 5: dead code (knip + jscpd)

Autonomous run (automation "Maintenace Workflow", task 83106bbc), against `origin/master`
at `c0e0cc1`, unchanged since the 2026-12-20 run. The result is added to the still-open
PR #108 instead of opening a second dead-code PR.

## Requested

Run `npx knip` and `npx jscpd src`. Remove only items that are certainly not used
dynamically or from outside the repository; put doubtful ones on a decision list.
Describe the three largest duplicates in the PR without refactoring them.

## Commands

- `npx knip` (6.58.0, no `knip.json`): 1 unused file, 1 unused dependency, 34 unlisted
  dependencies, 0 unused exports, 0 unused types. Same counts as on 2026-12-20.
- `npx knip --include exports,types,enumMembers,duplicates --include-entry-exports`:
  111 exports and 108 types, same counts as on 2026-12-20.
- `npx jscpd src`: fails with `path does not exist: src`. Ran instead
  `npx jscpd packages/app/src packages/core/src packages/db/src packages/ui/src --ignore "**/*.test.ts,**/*.test.tsx,**/migrations/**"`:
  26 clones, 259 duplicated lines (0.87 %) in 350 files.
  `npx` resolved jscpd 5.4.4; the previous run used 4.3.0 (17 clones, 186 lines). The code
  is identical, so the difference comes from the tool, not from new duplication.

## Removed

Nothing. No finding is certainly unused.

## Decision list

Unchanged; evidence is in `2026-12-20-weekly-maintenance-dead-code.md`. The Storybook
`staticDirs`, `main.tsx:122` and `Dockerfile` references were re-read today.

1. `packages/ui/.storybook/public/mockServiceWorker.js`: loaded by URL. Keep, ignore in knip.
2. `tsx` in `packages/db`: used by the MikroORM CLI, deliberate per `Dockerfile`. Keep, ignore in knip.
3. 34 unlisted dependency imports that resolve only through hoisting: declare them in the root?
4. 111 exports and 108 types on public entry points: trim the barrels?
5. No `knip.json`: add one, so that known items stop recurring?
6. New: `npx` fetches whatever jscpd/knip version is current, so weekly numbers are not
   comparable across releases. Pin the versions in the workflow?

## Three largest duplicates (not refactored)

1. `packages/core/src/config/env.ts:1-33` ↔ `packages/db/src/env.ts:1-31` (33 lines, plus
   `127-140` ↔ `48-57` and `73-78` ↔ `40-45`). The large block is the
   `PLATFORM_PRICE_BOUNDS` schema and parser; the smaller ones are the invitation/pricing
   variables and `DATABASE_URL`/`DB_*`. The 2026-12-20 log described the large block as the
   `DB_*` schema, which was wrong. The copy is documented as intentional in both files
   (the CLI loads `db` without `core`). `core` may import `db`, so a shared part would live in `db`.
2. `packages/core/src/services/availability/slot.service.ts:126-150` ↔
   `packages/core/src/services/sessions/text-session.service.ts:163-187` (25 lines).
   Constructor `{ em, clock, eventBus, session }` plus the null-session guard. `SlotService`
   then also requires the `mentor` role, so a shared helper needs an optional role.
3. `packages/app/src/app/sessions/[bookingId]/answer-panel.tsx:38-50` ↔
   `packages/app/src/app/sessions/[bookingId]/note-panel.tsx:49-61` (13 lines). The same two
   `Intl.DateTimeFormat` calls in `postedLabel` and `sentLabel`; only the leading word and the
   null case differ.

`booking.service.ts:268-279` ↔ `payment.service.ts:101-112` (third on 2026-12-20) is now
fourth at 12 lines, because jscpd 5 cuts the clone differently.

## Files touched

- `.ai/runs/2026-12-27-weekly-maintenance-dead-code.md` (this log)

No code changed, so no unit tests, lint or type check were run locally.
`npm run check:agents` passes.
