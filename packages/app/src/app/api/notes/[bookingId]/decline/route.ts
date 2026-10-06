import {
  makeOwnedCollectionRoute,
  noteDeclineSchema,
  type NoteDeclineInput,
  type NoteVersionDto,
} from '@devmentor/core';
import { requireBookingId } from '../../../sessions/booking-id';

export const dynamic = 'force-dynamic';

/**
 * Decline the sent note with a comment (#29, R12). **Only `POST` is destructured**: the note is
 * read through `GET /api/notes/{bookingId}`, and a second read path would be a second contract.
 *
 * No `role`; the mentee-only rule is the service's. The schema is the boundary's only job, so
 * a decline with no comment is a 422 with `fieldErrors.comment` — the one validation this
 * feature cannot soften.
 */
export const { POST } = makeOwnedCollectionRoute<NoteVersionDto, NoteDeclineInput>({
  // `async` so a missing id in the path is a rejected promise rather than a synchronous throw.
  create: async (_req, { sessionNoteService }, params, input) =>
    sessionNoteService.decline(requireBookingId(params), input),
  createSchema: noteDeclineSchema,
});
