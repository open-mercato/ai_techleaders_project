import type { Configuration } from '@mikro-orm/core';
import type { AbstractSqlDriver } from '@mikro-orm/postgresql';
import { describe, expect, it } from 'vitest';
import { MAX_ANSWER_LENGTH } from '../entities/bookings/booking.entity';
import { Migration20261005090000_written_answer } from '../../migrations/Migration20261005090000_written_answer';

function migration(): Migration20261005090000_written_answer {
  return new Migration20261005090000_written_answer(
    undefined as unknown as AbstractSqlDriver,
    undefined as unknown as Configuration,
  );
}

describe('written answer migration', () => {
  it('adds two nullable columns and bounds the answer, touching no existing row', () => {
    const subject = migration();

    subject.up();

    expect(subject.name).toBe('Migration20261005090000_written_answer');
    expect(subject.getQueries()).toEqual([
      'alter table "bookings" add column "written_answer" text null, add column "written_answer_at" timestamptz null;',
      `alter table "bookings" add constraint "bookings_written_answer_length" check (length("written_answer") >= 1 and length("written_answer") <= ${MAX_ANSWER_LENGTH});`,
    ]);
  });

  it('is reversible, dropping the constraint before the columns it reads', () => {
    const subject = migration();

    subject.down();

    expect(subject.getQueries()).toEqual([
      'alter table "bookings" drop constraint if exists "bookings_written_answer_length";',
      'alter table "bookings" drop column "written_answer", drop column "written_answer_at";',
    ]);
  });
});
