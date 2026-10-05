import { Migration } from '@mikro-orm/migrations';

/**
 * Give a booking an end, so one mentor's sessions can be compared as intervals.
 *
 * `bookings_active_slot_unique` arbitrates a **slot**, which is only the same thing as
 * arbitrating a mentor's time while every slot is bookable at one length. It is not: a slot
 * is booked at 25 or 50 minutes, E02 published slots with no minimum spacing
 * (`slots_active_mentor_profile_starts_at_unique` keys on the start alone), so a 50-minute
 * session at 14:00 runs to 14:50 across a published 14:30 that the slot index happily lets
 * a second mentee take. Both reach `confirmed`, both are paid, and the mentor owes two
 * sessions at once.
 *
 * Comparing intervals needs the end to exist as a column, which is what this migration adds.
 * `bookings_ends_at_matches_length` pins it to the two values it is derived from, so no
 * writer — a future service, a fixture, a hand-edit in psql — can set a start or a length
 * without the end following. The overlap rule itself is enforced in `BookingService.start`,
 * which takes the mentor-profile lock before the slot lock and refuses an overlapping
 * interval inside that transaction.
 *
 * **A backfill, not a default.** Existing rows get `starts_at + length_minutes`, computed the
 * same way the CHECK verifies it, before the column is made `not null` — so the constraint is
 * proven against every row already in the table rather than only against later inserts.
 */
export class Migration20261001153000_booking_window extends Migration {
  override name = 'Migration20261001153000_booking_window';

  override up(): void | Promise<void> {
    this.addSql(`alter table "bookings" add column "ends_at" timestamptz null;`);
    this.addSql(`update "bookings" set "ends_at" = "starts_at" + make_interval(mins => "length_minutes") where "ends_at" is null;`);
    this.addSql(`alter table "bookings" alter column "ends_at" set not null;`);
    this.addSql(`alter table "bookings" add constraint "bookings_ends_at_matches_length" check ("ends_at" = "starts_at" + make_interval(mins => "length_minutes"));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "bookings" drop constraint if exists "bookings_ends_at_matches_length";`);
    this.addSql(`alter table "bookings" drop column "ends_at";`);
  }
}
