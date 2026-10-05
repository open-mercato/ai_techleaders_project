import type { BookingStatus } from '@devmentor/db';

/**
 * Whether a booking still holds the mentor's time at `now`.
 *
 * **One predicate for the write and the read.** `BookingService.start` refuses a reservation
 * that overlaps a booking for which this is true, and `SlotService` stops offering a length,
 * or refuses to remove a slot, for exactly the same bookings (#74). If the two answered the
 * question differently the mentor page would offer a time the server then refuses with a
 * 409, or hide a time the server would sell — so the rule lives here once.
 *
 * **Fail closed.** A `confirmed` booking always holds its time. A `pending` hold does until it
 * has demonstrably lapsed; a `pending` row with no expiry is a data anomaly, not a lapsed
 * hold, and selling its hour could sell one someone is already paying for. `expired` and
 * `cancelled` rows hold nothing.
 */
export function occupiesTime(
  booking: { status: BookingStatus; expiresAt?: Date | null },
  now: Date,
): boolean {
  if (booking.status === 'confirmed') return true;
  if (booking.status !== 'pending') return false;
  const heldUntil = booking.expiresAt ?? null;
  return heldUntil === null || heldUntil > now;
}
