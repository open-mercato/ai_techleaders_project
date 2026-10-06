import type { Configuration } from '@mikro-orm/core';
import type { AbstractSqlDriver } from '@mikro-orm/postgresql';

/**
 * Build a migration with no driver or configuration, which is all a test needs: `up()` and
 * `down()` only queue SQL strings that `getQueries()` hands back, and nothing connects.
 */
export function migrationSubject<M>(
  Migration: new (driver: AbstractSqlDriver, config: Configuration) => M,
): M {
  return new Migration(
    undefined as unknown as AbstractSqlDriver,
    undefined as unknown as Configuration,
  );
}
