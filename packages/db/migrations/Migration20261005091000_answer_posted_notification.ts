import { Migration } from '@mikro-orm/migrations';

/**
 * Let a notification be about a posted written answer (#27, D05).
 *
 * Widening a membership `CHECK` is additive: no existing row carries the new value, so `up`
 * is safe, and it ships *before* anything writes one. `down` is the narrowing direction, so it
 * first removes the rows that would violate the narrower check — an `answer_posted`
 * notification is only a pointer to a session, so deleting one loses no record the answer
 * itself does not keep (it lives on the booking).
 */
export class Migration20261005091000_answer_posted_notification extends Migration {
  override name = 'Migration20261005091000_answer_posted_notification';

  override up(): void | Promise<void> {
    this.addSql(`alter table "notifications" drop constraint "notifications_kind_check";`);
    this.addSql(`alter table "notifications" add constraint "notifications_kind_check" check ("kind" in ('booking_confirmed', 'booking_cancelled', 'payout_held', 'answer_posted'));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`delete from "notifications" where "kind" = 'answer_posted';`);
    this.addSql(`alter table "notifications" drop constraint "notifications_kind_check";`);
    this.addSql(`alter table "notifications" add constraint "notifications_kind_check" check ("kind" in ('booking_confirmed', 'booking_cancelled', 'payout_held'));`);
  }
}
