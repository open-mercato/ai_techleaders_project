import { describe, expect, it } from 'vitest';
import { Migration20261008120000_invitation_batches } from '../../migrations/Migration20261008120000_invitation_batches';
import { migrationSubject } from './migration-subject';

const migration = () => migrationSubject(Migration20261008120000_invitation_batches);

describe('invitation-batches migration', () => {
  it('creates the batch table with its unique number, opener FK and non-negative CHECK', () => {
    const subject = migration();

    subject.up();

    expect(subject.name).toBe('Migration20261008120000_invitation_batches');
    const queries = subject.getQueries();
    expect(queries[0]).toMatch(/^create table "invitation_batches"/);
    expect(queries).toContain(
      `alter table "invitation_batches" add constraint "invitation_batches_number_unique" unique ("number");`,
    );
    expect(queries).toContain(
      `alter table "invitation_batches" add constraint "invitation_batches_opened_by_id_foreign" foreign key ("opened_by_id") references "users" ("id") on delete restrict;`,
    );
    expect(queries).toContain(
      `alter table "invitation_batches" add constraint "invitation_batches_number_non_negative" check ("number" >= 0);`,
    );
  });

  it('backfills existing invitations into batch 0 before making the batch required', () => {
    const subject = migration();

    subject.up();

    const queries = subject.getQueries().map(String);
    const backfill = queries.findIndex((query) => query.startsWith('insert into "invitation_batches"'));
    const point = queries.indexOf(
      `update "invitations" set "batch_id" = (select "id" from "invitation_batches" where "number" = 0);`,
    );
    const required = queries.indexOf(`alter table "invitations" alter column "batch_id" set not null;`);
    // Batch 0 exists only when there is something to put in it.
    expect(queries[backfill]).toContain('having count(*) > 0');
    expect(queries[backfill]).toContain('min("created_at")');
    expect(backfill).toBeGreaterThan(-1);
    expect(point).toBeGreaterThan(backfill);
    expect(required).toBeGreaterThan(point);
    expect(queries).toContain(`alter table "invitations" drop column "batch";`);
    expect(queries).toContain(
      `alter table "invitations" add constraint "invitations_batch_id_foreign" foreign key ("batch_id") references "invitation_batches" ("id") on delete restrict;`,
    );
    expect(queries.at(-1)).toBe(
      `create index "invitations_batch_index" on "invitations" ("batch_id");`,
    );
  });

  it('reverts to the nullable label column (left empty) and drops the batch table', () => {
    const subject = migration();

    subject.down();

    expect(subject.getQueries()).toEqual([
      `alter table "invitations" add "batch" varchar(64) null;`,
      `alter table "invitations" drop constraint "invitations_batch_id_foreign";`,
      `drop index "invitations_batch_index";`,
      `alter table "invitations" drop column "batch_id";`,
      `drop table if exists "invitation_batches" cascade;`,
    ]);
  });
});
