import { Migration } from '@mikro-orm/migrations';

/**
 * Let a notification be about the mentee's decision on a session note (#29, R12): approved, or
 * declined with a comment.
 *
 * Widening a membership `CHECK` is additive: no existing row carries the new values, so `up` is
 * safe, and it ships *before* anything writes one. `down` is the narrowing direction, so it first
 * removes the rows that would violate the narrower check — these notifications are only pointers
 * to a session, so deleting them loses no record the note itself does not keep (it lives in
 * `session_notes`).
 */
export class Migration20261005094000_note_decision_notifications extends Migration {
  override name = 'Migration20261005094000_note_decision_notifications';

  override up(): void | Promise<void> {
    this.addSql(`alter table "notifications" drop constraint "notifications_kind_check";`);
    this.addSql(`alter table "notifications" add constraint "notifications_kind_check" check ("kind" in ('booking_confirmed', 'booking_cancelled', 'payout_held', 'answer_posted', 'note_awaiting_approval', 'note_approved', 'note_declined'));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`delete from "notifications" where "kind" in ('note_approved', 'note_declined');`);
    this.addSql(`alter table "notifications" drop constraint "notifications_kind_check";`);
    this.addSql(`alter table "notifications" add constraint "notifications_kind_check" check ("kind" in ('booking_confirmed', 'booking_cancelled', 'payout_held', 'answer_posted', 'note_awaiting_approval'));`);
  }
}
