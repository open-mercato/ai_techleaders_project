# `npm run setup` leaves a dev server you can sign in to

Date: 2026-12-04
Status: implemented on PR #106 (`ee574a3`, merged 2026-12-04 as `c0e0cc1`).

## Problem / Goal

On a fresh clone, `npm install && npm run setup && npm run dev` starts an app nobody can sign in to:

- **No session secret.** `.env.example` leaves `SESSION_SECRET` unset on purpose, so every sign-in fails closed.
- **No admin access.** `.env.example` leaves `OPERATOR_EMAILS` empty, so `mock-operator` is redirected from `/admin` to `/mentor`.
- **Root `.env` ignored.** `npm run dev` never reads it, because Next loads env files only from `packages/app`. Setting the two values above has no effect until the developer links or copies the file (lesson 2026-11-05).
- **Almost no data.** The default seed is near-empty, so `/mentors` and the signed-in screens have nothing to show unless the developer also runs `npm run db:seed:demo`.

PR #104 documented the manual workaround. The workaround was wrong in two places: it listed `mock-mentor` as a password account (it has no password), and it did not mention `OPERATOR_EMAILS`.

Goal: the three documented commands give a running app with demo data, where `mock-mentee` and `mock-operator` can sign in and the operator reaches `/admin`.

## Non-goals

- Changing production configuration, `npm run start`, or the Docker image. Production still needs a real `SESSION_SECRET` and `OPERATOR_EMAILS`.
- Changing the integration harness. It starts the app with `npm run start` and its own environment, so the root `.env` of a developer machine must keep not leaking into it.
- Making `mock-mentor` reachable in development. It is GitHub-only by design, and the mock identity adapter is restricted to integration-test runs.

## Approach

1. **`npm run dev` loads the root `.env`.** `packages/app`'s `dev` script starts Next with `node --env-file-if-exists=../../.env`.
   - Node's own parser keeps the JSON in `PLATFORM_PRICE_BOUNDS` intact.
   - Variables already in the environment win over the file.
   - Next still loads `packages/app/.env*` afterwards without overriding anything.
   - `start` is unchanged.
2. **New setup step "Prepare local sign-in"**, run after "Configure .env". It fills only values that are unset or empty, and never replaces a value the developer chose:
   - `SESSION_SECRET` gets a freshly generated random value: 32 random bytes, base64. The secret is never printed.
   - `OPERATOR_EMAILS` gets `mock-operator@devmentor.test`.

   It reports `ran` with the names of the filled keys, or `skipped`. The decision is the pure `applyDevelopmentDefaults` in `steps.mjs`; randomness comes from a new `randomSecret` effect.
3. **Setup seeds demo data.** The seed step runs `npm run db:seed:demo` instead of `npm run db:seed`. Integration tests are unaffected, because they create and seed their own database.
4. **The setup summary names the demo accounts** and where their password lives.
5. **Docs.**
   - README, AGENTS.md and `docs/DEVELOPMENT.md` describe the three-command flow, drop the manual secret and link steps, and correct the account list.
   - The `.env.example` comments say setup fills these values.
   - A lesson records the change.

## Acceptance criteria

- [x] With an `.env` copied from `.env.example`, setup writes a `SESSION_SECRET` of at least 32 characters and `OPERATOR_EMAILS=mock-operator@devmentor.test`. A second run reports the step as `skipped`.
- [x] Setup does not overwrite an `.env` that already sets either value.
- [x] `npm run dev` with no `packages/app/.env` picks up `DB_PORT`, `SESSION_SECRET` and `OPERATOR_EMAILS` from the root `.env`.
- [x] After setup, `/mentors` lists the catalogue mentors. `mock-mentee` and `mock-operator` sign in with the seed password, and `mock-operator` gets 200 on `/admin`.
- [x] `npm run test:unit:coverage` stays at 100% per file, including `scripts/setup/*`. Lint and typecheck pass.
- [x] A drift test fails if setup's default operator email stops matching `SEED_OPERATOR_EMAIL` in the database seeder.
