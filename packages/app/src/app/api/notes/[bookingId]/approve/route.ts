import { ownedAction, type NoteVersionDto } from '@devmentor/core';
import { requireBookingId } from '../../../sessions/booking-id';

export const dynamic = 'force-dynamic';

/**
 * Approve the sent note in full (#29, D02, R12). `POST` with no body: the decision is the whole
 * request, and what is approved is the text the mentee was shown.
 *
 * No `role`; the party check and the mentee-only rule belong to `SessionNoteService`, which also
 * re-reads the row under a lock so a tab left open across a transition is told what actually
 * happened (409). Approval is terminal, which is why the panel confirms before calling this.
 */
export const POST = ownedAction<NoteVersionDto>({
  run: async (_req, { sessionNoteService }, params) =>
    sessionNoteService.approve(requireBookingId(params)),
});
