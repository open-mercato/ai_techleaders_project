import {
  makeOwnedResourceRoute,
  noteDraftSchema,
  type NoteDraftInput,
  type NoteVersionDto,
  type NoteViewDto,
} from '@devmentor/core';
import { requireBookingId } from '../../sessions/booking-id';

export const dynamic = 'force-dynamic';

/**
 * Read, and write the draft of, one session's private note (#28).
 *
 * **There is deliberately no list route** — no `/api/notes` — so a note is reachable only
 * through its booking, behind `TextSessionService`'s party check. That is what makes "no route
 * hands a note to a non-party" true by construction rather than by a filter someone must
 * remember.
 *
 * No `role`: who may read is *both* parties and who may write is *the booking's own* mentor,
 * which are party questions `SessionNoteService` decides. An operator is refused like a
 * stranger. `apiHandler` requires the CSRF header on `PUT`; the schema is the boundary's only
 * job, and the "answer first" and "awaiting the mentee" rules are state policy in the service.
 */
export const { GET, PUT } = makeOwnedResourceRoute<NoteViewDto | NoteVersionDto, NoteDraftInput>({
  // `async` so a missing id in the path is a rejected promise rather than a synchronous throw.
  get: async (_req, { sessionNoteService }, params) =>
    sessionNoteService.getForParty(requireBookingId(params)),
  update: async (_req, { sessionNoteService }, params, input) =>
    sessionNoteService.saveDraft(requireBookingId(params), input),
  updateSchema: noteDraftSchema,
});
