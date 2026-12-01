import { Migration } from '@mikro-orm/migrations';

/**
 * Quality disputes (E05-S03, D10/R09): the `disputes` table and the `dispute_resolved`
 * notification kind.
 *
 * A new table, so no existing row is touched. The database arbitrates two invariants: the
 * partial unique index allows one `open` dispute per booking (a resolved one never blocks a
 * later dispute), and `disputes_resolution_complete` sets the four resolution fields together,
 * exactly when the status is `resolved`. Every foreign key restricts: a dispute is a record
 * of a decision about money and must outlive nothing it refers to.
 *
 * `down` drops the table and narrows the notification kinds back, deleting the
 * `dispute_resolved` notifications first so the narrower CHECK can be re-added.
 */
export class Migration20261008133000_disputes extends Migration {

  override name = 'Migration20261008133000_disputes';

  override up(): void | Promise<void> {
    this.addSql(`create table "disputes" ("id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "booking_id" uuid not null, "raised_by_id" uuid not null, "reason" text not null, "status" text not null default 'open', "outcome" text null, "outcome_note" text null, "resolved_by_id" uuid null, "resolved_at" timestamptz null, primary key ("id"));`);
    this.addSql(`create unique index "disputes_open_booking_unique" on "disputes" ("booking_id") where "status" = 'open';`);

    this.addSql(`alter table "notifications" drop constraint "notifications_kind_check";`);
    this.addSql(`alter table "notifications" add constraint "notifications_kind_check" check ("kind" in ('booking_confirmed', 'booking_cancelled', 'payout_held', 'answer_posted', 'note_awaiting_approval', 'note_approved', 'note_declined', 'dispute_resolved'));`);

    this.addSql(`alter table "disputes" add constraint "disputes_booking_id_foreign" foreign key ("booking_id") references "bookings" ("id") on delete restrict;`);
    this.addSql(`alter table "disputes" add constraint "disputes_raised_by_id_foreign" foreign key ("raised_by_id") references "users" ("id") on delete restrict;`);
    this.addSql(`alter table "disputes" add constraint "disputes_resolved_by_id_foreign" foreign key ("resolved_by_id") references "users" ("id") on delete restrict;`);
    this.addSql(`alter table "disputes" add constraint "disputes_resolution_complete" check (("status" = 'resolved') = ("outcome" is not null) and ("status" = 'resolved') = ("outcome_note" is not null) and ("status" = 'resolved') = ("resolved_by_id" is not null) and ("status" = 'resolved') = ("resolved_at" is not null));`);
    this.addSql(`alter table "disputes" add constraint "disputes_status_check" check ("status" in ('open', 'resolved'));`);
    this.addSql(`alter table "disputes" add constraint "disputes_outcome_check" check ("outcome" in ('no_refund', 'manual_refund'));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "disputes" cascade;`);

    this.addSql(`delete from "notifications" where "kind" = 'dispute_resolved';`);
    this.addSql(`alter table "notifications" drop constraint "notifications_kind_check";`);
    this.addSql(`alter table "notifications" add constraint "notifications_kind_check" check ("kind" in ('booking_confirmed', 'booking_cancelled', 'payout_held', 'answer_posted', 'note_awaiting_approval', 'note_approved', 'note_declined'));`);
  }

}
