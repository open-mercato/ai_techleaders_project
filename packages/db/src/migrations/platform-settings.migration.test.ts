import { describe, expect, it } from 'vitest';
import { Migration20261008130000_platform_settings } from '../../migrations/Migration20261008130000_platform_settings';
import { migrationSubject } from './migration-subject';

const migration = () => migrationSubject(Migration20261008130000_platform_settings);

describe('platform-settings migration', () => {
  it('creates the table with its checks and seeds the one row from the compiled-in defaults', () => {
    const subject = migration();

    subject.up();

    expect(subject.name).toBe('Migration20261008130000_platform_settings');
    const queries = subject.getQueries().map(String);
    expect(queries[0]).toMatch(/^create table "platform_settings"/);
    for (const name of [
      'platform_settings_updated_by_id_foreign',
      'platform_settings_single_row',
      'platform_settings_bounds_25',
      'platform_settings_bounds_50',
      'platform_settings_fee_percent',
      'platform_settings_currency_check',
    ]) {
      expect(queries.some((query) => query.includes(`"${name}"`))).toBe(true);
    }
    expect(queries.at(-1)).toBe(
      `insert into "platform_settings" ("id", "created_at", "updated_at", "min_price_25_cents", "max_price_25_cents", "min_price_50_cents", "max_price_50_cents", "fee_percent", "currency", "updated_by_id") values (1, now(), now(), 9000, 60000, 18000, 120000, 20, 'PLN', null);`,
    );
  });

  it('is reversible by dropping the table', () => {
    const subject = migration();

    subject.down();

    expect(subject.getQueries()).toEqual(['drop table if exists "platform_settings" cascade;']);
  });
});
