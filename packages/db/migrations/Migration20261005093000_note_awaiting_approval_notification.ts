import { Migration } from '@mikro-orm/migrations';

/**
 * Let a notification be about a session note awaiting the mentee's approval (#28, R12).
 *
 * Widening a membership `CHECK` is additive: no existing row carries the new value, so `up`
 * is safe, and it ships *before* anything writes one. `down` is the narrowing direction, so it
 * first removes the rows that would violate the narrower check — a `note_awaiting_approval`
 * notification is only a pointer to a session, so deleting one loses no record the note itself
 * does not keep (it lives in `session_notes`).
 */
export class Migration20261005093000_note_awaiting_approval_notification extends Migration {
  override name = 'Migration20261005093000_note_awaiting_approval_notification';

  override up(): void | Promise<void> {
    this.addSql(`alter table "notifications" drop constraint "notifications_kind_check";`);
    this.addSql(`alter table "notifications" add constraint "notifications_kind_check" check ("kind" in ('booking_confirmed', 'booking_cancelled', 'payout_held', 'answer_posted', 'note_awaiting_approval'));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`delete from "notifications" where "kind" = 'note_awaiting_approval';`);
    this.addSql(`alter table "notifications" drop constraint "notifications_kind_check";`);
    this.addSql(`alter table "notifications" add constraint "notifications_kind_check" check ("kind" in ('booking_confirmed', 'booking_cancelled', 'payout_held', 'answer_posted'));`);
  }
}
