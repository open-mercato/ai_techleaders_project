# scripts/setup — `npm run setup`

The one-command installer runs `npm install`, creates `.env` from `.env.example`, makes
PostgreSQL available, then runs migrations and the seed.

- **Idempotent.** Every step reports itself as `ran` or `skipped`. An existing `.env` is never
  overwritten. The dev server is deliberately not started, because `npm run dev` never exits.
- **Docker is a fallback, not a requirement.** Setup TCP-probes the configured address
  (`DATABASE_URL`, else `DB_HOST`/`DB_PORT`, with the environment taking precedence over
  `.env`) and reuses any PostgreSQL already listening. Compose is used only when nothing
  answers.
- It is plain Node ESM using only `node:*` built-ins, so it runs on a fresh clone before
  `npm install`. Pure decisions live in `scripts/setup/steps.mjs`, all I/O sits behind the
  injectable effects in `scripts/setup/effects.mjs`, and ordering is in
  `scripts/setup/run.mjs`.
- **`process.env` exception.** Setup cannot import zod, so `effects.mjs` reads
  `process.env`, `process.version` and `process.platform` behind the `SetupEffects`
  adapter. `steps.mjs` (`resolveDatabaseTarget`) re-implements the `DATABASE_URL`-over-`DB_*`
  precedence. Keep it in step with `packages/core/src/config/env.ts` and
  `packages/db/src/env.ts`.
