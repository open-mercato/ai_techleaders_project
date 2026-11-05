import { Migration } from '@mikro-orm/migrations';

/**
 * Add the private session note (R12, D20, #28): one row per *version*, with a status.
 *
 * A new table and nothing else, so no existing row is touched. The database arbitrates the
 * invariants: unique `(booking, version)`, at most one live (`draft` or `awaiting_approval`)
 * version per session, at most one `approved` version, and the two `CHECK`s that tie a
 * decline to its comment and a sent version to its `sent_at`. `booking` restricts rather than
 * cascades, because the note is the mentor's asset. `down` drops the table, which is safe
 * only because nothing else references it.
 *
 * Length bounds are two comparisons rather than `between`, because PostgreSQL rewrites
 * `between` and MikroORM then reports permanent schema drift.
 */
export class Migration20261005092000_notes extends Migration {

  override name = 'Migration20261005092000_notes';

  override up(): void | Promise<void> {
    this.addSql(`create table "session_notes" ("id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "booking_id" uuid not null, "version" int not null, "body" text not null, "status" text not null default 'draft', "decline_comment" text null, "sent_at" timestamptz null, "decided_at" timestamptz null, primary key ("id"));`);
    this.addSql(`alter table "session_notes" add constraint "session_notes_booking_version_unique" unique ("booking_id", "version");`);
    this.addSql(`create unique index "session_notes_live_booking_unique" on "session_notes" ("booking_id") where "status" in ('draft', 'awaiting_approval');`);
    this.addSql(`create unique index "session_notes_approved_booking_unique" on "session_notes" ("booking_id") where "status" = 'approved';`);

    this.addSql(`alter table "session_notes" add constraint "session_notes_booking_id_foreign" foreign key ("booking_id") references "bookings" ("id") on delete restrict;`);
    this.addSql(`alter table "session_notes" add constraint "session_notes_body_length" check (length("body") >= 1 and length("body") <= 20000);`);
    this.addSql(`alter table "session_notes" add constraint "session_notes_decline_comment" check (("status" = 'declined') = ("decline_comment" is not null));`);
    this.addSql(`alter table "session_notes" add constraint "session_notes_sent" check ("status" = 'draft' or "sent_at" is not null);`);
    this.addSql(`alter table "session_notes" add constraint "session_notes_status_check" check ("status" in ('draft', 'awaiting_approval', 'approved', 'declined'));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "session_notes" cascade;`);
  }

}
