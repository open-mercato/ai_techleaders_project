import { z } from 'zod';

/** Long enough for a careful account of what went wrong, short enough to read in one sitting. */
export const MAX_DISPUTE_TEXT_LENGTH = 4_000;

/**
 * Raising a quality dispute (E05-S03): the session, and the party's own words. Parsed by
 * `POST /api/disputes` and by the session page's form, so it imports nothing but zod.
 */
export const disputeCreateSchema = z.object({
  bookingId: z.uuid('This session could not be identified.'),
  reason: z
    .string()
    .trim()
    .min(1, 'Say what went wrong in the session.')
    .max(MAX_DISPUTE_TEXT_LENGTH, `Keep it under ${MAX_DISPUTE_TEXT_LENGTH} characters.`),
});

export type DisputeCreateInput = z.infer<typeof disputeCreateSchema>;

/** `GET /api/disputes?booking=<id>`: the session whose dispute either party asks about. */
export const disputeBookingQuerySchema = z.object({ booking: z.uuid() });
