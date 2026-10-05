import type { Configuration } from '@mikro-orm/core';
import type { AbstractSqlDriver } from '@mikro-orm/postgresql';
import { describe, expect, it } from 'vitest';
import { Migration20261001153000_booking_window } from '../../migrations/Migration20261001153000_booking_window';

function migration(): Migration20261001153000_booking_window {
  return new Migration20261001153000_booking_window(
    undefined as unknown as AbstractSqlDriver,
    undefined as unknown as Configuration,
  );
}

describe('booking window migration', () => {
  it('backfills every existing row before the column becomes mandatory', () => {
    const subject = migration();

    subject.up();

    expect(subject.name).toBe('Migration20261001153000_booking_window');
    // The order is the whole point: a `not null` added before the backfill would fail on any
    // table that already has bookings, and the CHECK is added last so it is verified against
    // rows that have already been given their end.
    expect(subject.getQueries()).toEqual([
      'alter table "bookings" add column "ends_at" timestamptz null;',
      'update "bookings" set "ends_at" = "starts_at" + make_interval(mins => "length_minutes") where "ends_at" is null;',
      'alter table "bookings" alter column "ends_at" set not null;',
      'alter table "bookings" add constraint "bookings_ends_at_matches_length" check ("ends_at" = "starts_at" + make_interval(mins => "length_minutes"));',
    ]);
  });

  it('is reversible, dropping the constraint before the column it covers', () => {
    const subject = migration();

    subject.down();

    expect(subject.getQueries()).toEqual([
      'alter table "bookings" drop constraint if exists "bookings_ends_at_matches_length";',
      'alter table "bookings" drop column "ends_at";',
    ]);
  });
});
