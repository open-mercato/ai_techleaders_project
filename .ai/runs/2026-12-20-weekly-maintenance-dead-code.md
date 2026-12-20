# 2026-12-20 — weekly maintenance, step 5: dead code (knip + jscpd)

Autonomous run (automation "Maintenace Workflow", task e2324b56), against
`origin/master` at `c0e0cc1`.

## Requested

Run `npx knip` and `npx jscpd src`. Remove only items that are certainly not used
dynamically or from outside the repository; put doubtful ones on a decision list.
Describe the three largest duplicates in the PR without refactoring them.

## Commands

- `npx knip` (knip 6.57.0, still no `knip.json`): 1 unused file, 1 unused dependency,
  34 unlisted dependencies, **0 unused exports, 0 unused types**.
- Cross-check: `npx knip --include exports,types,… --include-entry-exports` → 111 exports
  and 108 types, all of them on the packages' public entry points (`index.ts` barrels and
  the `@devmentor/core/validators/*` wildcard subpath). See decision item 4.
- `npx jscpd src` → `ENOENT … /src`. The repo has no root `src/`. Ran instead:
  `npx jscpd packages/app/src packages/core/src packages/db/src packages/ui/src --ignore "**/*.test.ts,**/*.test.tsx,**/migrations/**"`
  (jscpd 4.3.0) → 17 exact clones, 186 duplicated lines (0.56 %) in 530 files.
  Down from 18 clones / 233 lines (0.88 %) on 2026-11-29.

## Removed (certain)

Nothing. The default knip run reports no unused exports or types, and every other
finding has a runtime or deploy-time user (see below). No production file changed.

## Decision list (kept — not certain)

1. **`packages/ui/.storybook/public/mockServiceWorker.js`** (knip: unused file). Used at
   runtime by URL: Storybook serves it via `staticDirs: ['./public']`
   (`packages/ui/.storybook/main.ts:9`), and `prototypes/devmentor-journey/main.tsx:122`
   registers `/mockServiceWorker.js`. Keep; add to knip `ignore`.
2. **`tsx` in `packages/db/package.json`** (knip: unused dependency). Loaded implicitly by
   the MikroORM CLI to read the TypeScript config, migrations and seeders. `Dockerfile:38-40`
   calls it a deliberate production dependency of `@devmentor/db`. Keep; add to knip
   `ignoreDependencies`.
3. **34 unlisted dependencies** (`lucide-react`, `msw`, `msw/node`, `msw/browser`, `zod` in
   `prototypes/devmentor-journey/`; `@tailwindcss/vite` in `scripts/build-prototype.mjs`;
   `@mikro-orm/postgresql` in `tests/integration/migrations.integration.test.ts`). All are
   used and resolve only through workspace hoisting. Declaring them in the root
   `devDependencies` adds to the manifest, so it is out of scope here.
4. **Entry-point exports (111 values, 108 types).** Only reported with
   `--include-entry-exports`. They are the declared public API of `@devmentor/core` and
   `@devmentor/db` (`package.json` `exports`, including the `./validators/*` wildcard, which
   makes e.g. `EMAIL_MAX_CHARACTERS` in `validators/auth/fields.ts` importable). Knip also
   flags `assertProductionSecrets`, which `npm run deploy:preflight` loads through a
   `tsx -e` string, so this mode has false positives. Decide whether to trim the barrels;
   not deleted here.
5. **No `knip.json`.** Items 1–3 repeat for the fourth week in a row (also on 11-06, 11-15,
   11-29). A config with the ignores above would make the weekly run report only new
   findings.

## Three largest duplicates (described, not refactored)

1. **Env schema: `packages/core/src/config/env.ts:1-42` ↔ `packages/db/src/env.ts:1-38`**
   (42 lines, plus 8 more at `73-80` ↔ `40-46`). It's the same zod `DATABASE_URL` /
   `DB_*` schema and parsing helpers. **Intentional:** `db` is the leaf package and must not
   import `core` (ESLint `no-restricted-imports`), and the MikroORM CLI loads `db`'s env
   without `core`. If it is ever extracted, the shared part belongs in `db` and `core`
   imports it.
2. **Service constructor + session guard:
   `packages/core/src/services/availability/slot.service.ts:126-150` ↔
   `packages/core/src/services/sessions/text-session.service.ts:163-187`** (25 lines; the
   same pattern also overlaps `mentor-profile.service.ts:239-251` and
   `dispute.service.ts:160-171`). It's the awilix constructor
   `{ em, clock, eventBus, session }` with field assignments and
   `void session.catch(() => undefined)`, followed by
   `if (session === null) throw new UnauthorizedError()`. A shared `resolveSession(session,
   role?)` helper would remove most of it.
3. **Mentee session guard: `packages/core/src/services/bookings/booking.service.ts:268-281`
   ↔ `packages/core/src/services/payments/payment.service.ts:101-128`** (14 lines). It's the
   tail of the constructor (`this.session = …; this.platformSettingsService = …;
   void session.catch(…)`) plus an identical `menteeSession()` (null → 401, `requireRole
   'mentee'`). It's the same helper candidate as item 2.

Fourth, for reference: `answer-panel.tsx:38-50` ↔ `note-panel.tsx:49-61` (13 lines, date
label formatting), unchanged since 11-29.

## Files touched

- `.ai/runs/2026-12-20-weekly-maintenance-dead-code.md` (this log)

## Outcome

PR with this log only; no code removed. Before merging any future dead-code deletion,
merge the latest master and rerun `npm run typecheck` (lesson from 2026-12-04, PR #105).
