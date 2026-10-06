import { ownedAction, type NoteVersionDto } from '@devmentor/core';
import { requireBookingId } from '../../../sessions/booking-id';

export const dynamic = 'force-dynamic';

/**
 * Send the draft note to the mentee for approval (#28). `POST` with no body: the transition is
 * the whole request, and the text sent is the text last saved.
 *
 * No `role`; the party check and the mentor-only rule belong to `SessionNoteService`, which
 * also re-reads the row under a lock so a tab left open across a transition is told what
 * actually happened (409).
 */
export const POST = ownedAction<NoteVersionDto>({
  run: async (_req, { sessionNoteService }, params) =>
    sessionNoteService.sendForApproval(requireBookingId(params)),
});
