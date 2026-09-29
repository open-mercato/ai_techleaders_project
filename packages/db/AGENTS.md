# packages/db — `@devmentor/db`

MikroORM config, entities, migrations and seeders. This is the leaf package: the only one that
imports `@mikro-orm/*`, and it knows nothing about the others.

## Where things go

- Entities: `packages/db/src/entities/<concept>/<name>.entity.ts`.
- Seeders: `packages/db/src/seeders/`. The CLI's env schema is `packages/db/src/env.ts`.

## MikroORM v7 gotchas

- `@mikro-orm/core` has no decorators. Define entities with `defineEntity` and the `p`
  (`defineEntity.properties`) builders. For cross-entity relations, use a per-property
  thunk (`user: () => p.oneToOne(User)...`) so the reference resolves lazily at discovery
  (this avoids circular-import and wrapping bugs).
- Entities are registered as `globalThis` singletons (`packages/db/src/entities/define.ts`)
  so Next's RSC/SSR/route graphs share one schema object. Without this, `populate` breaks.
- `MikroORM.init()` does not connect. `getOrm()` calls `orm.connect()` explicitly and does
  not cache a failed connection, so the app recovers when the DB comes back. The ORM and the
  container are cached on `globalThis` to survive HMR.
- `em.persistAndFlush()` was removed. Use `em.persist(e); await em.flush()`.
- `em.execute` returns raw rows: snake_case columns, and `timestamptz` as a non-ISO string.
  Compute derived values in SQL and cast them.
- Environment variables merge *under* file config, so a `MIKRO_ORM_*` override of a key
  `config.ts` sets is silently ignored. Add a zod-validated input instead (see
  `DB_MIGRATIONS_SNAPSHOT`), and never flip `preferEnvVars`.
- The full write-ups: `.ai/lessons/2026-09-01-mikro-orm-v7-next-monorepo.md` and
  `.ai/lessons.md`.

## Commands (from the repo root)

- `npm run db:up` / `npm run db:down`: local Postgres via `docker-compose.yml`
  (`devmentor`/`devmentor`/`devmentor`, matching `.env.example`).
- `npm run db:migration:create -- --name <x>`: generate a migration from the entity diff.
- `npm run db:migrate` / `npm run db:migrate:down`: apply or revert migrations.
- `npm run db:seed`: run the default seeder.

Schema and seed compatibility rules are in `BACKWARD_COMPATIBILITY.md` §3.
