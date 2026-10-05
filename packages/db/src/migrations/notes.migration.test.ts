import type { Configuration } from '@mikro-orm/core';
import type { AbstractSqlDriver } from '@mikro-orm/postgresql';
import { describe, expect, it } from 'vitest';
import { MAX_NOTE_LENGTH } from '../entities/notes/session-note.entity';
import { Migration20261005092000_notes } from '../../migrations/Migration20261005092000_notes';

function migration(): Migration20261005092000_notes {
  return new Migration20261005092000_notes(
    undefined as unknown as AbstractSqlDriver,
    undefined as unknown as Configuration,
  );
}

describe('notes migration', () => {
  it('creates the table with its arbitrating indexes and checks', () => {
    const subject = migration();

    subject.up();

    expect(subject.name).toBe('Migration20261005092000_notes');
    const queries = subject.getQueries();
    expect(queries).toHaveLength(9);
    expect(queries[0]).toMatch(/^create table "session_notes"/);
    expect(queries).toContain(
      `alter table "session_notes" add constraint "session_notes_booking_version_unique" unique ("booking_id", "version");`,
    );
    expect(queries).toContain(
      `create unique index "session_notes_live_booking_unique" on "session_notes" ("booking_id") where "status" in ('draft', 'awaiting_approval');`,
    );
    expect(queries).toContain(
      `create unique index "session_notes_approved_booking_unique" on "session_notes" ("booking_id") where "status" = 'approved';`,
    );
    expect(queries).toContain(
      `alter table "session_notes" add constraint "session_notes_booking_id_foreign" foreign key ("booking_id") references "bookings" ("id") on delete restrict;`,
    );
    expect(queries).toContain(
      `alter table "session_notes" add constraint "session_notes_body_length" check (length("body") >= 1 and length("body") <= ${MAX_NOTE_LENGTH});`,
    );
    expect(queries).toContain(
      `alter table "session_notes" add constraint "session_notes_decline_comment" check (("status" = 'declined') = ("decline_comment" is not null));`,
    );
    expect(queries).toContain(
      `alter table "session_notes" add constraint "session_notes_sent" check ("status" = 'draft' or "sent_at" is not null);`,
    );
  });

  it('is reversible by dropping the table', () => {
    const subject = migration();

    subject.down();

    expect(subject.getQueries()).toEqual(['drop table if exists "session_notes" cascade;']);
  });
});
