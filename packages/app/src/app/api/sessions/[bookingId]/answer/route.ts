import {
  answerUpdateSchema,
  makeOwnedResourceRoute,
  type AnswerUpdateInput,
  type SessionAnswerDto,
} from '@devmentor/core';
import { requireBookingId } from '../../booking-id';

export const dynamic = 'force-dynamic';

/**
 * Post or replace a session's written answer (#27).
 *
 * **Only `PUT` is destructured**, so this address has no `GET`: the answer is read as part of
 * `GET /api/sessions/{bookingId}`, behind the same party check, and a second read path for the
 * same field would be a second contract to keep in step.
 *
 * No `role`, for the reason the session's own route has none: who may answer is a *party*
 * question (the booking's own mentor, not "any mentor"), and `TextSessionService.postAnswer`
 * decides it, so an operator or another session's mentor is refused there. `apiHandler`
 * requires the CSRF header because this is a mutation; the schema is the boundary's only job.
 */
export const { PUT } = makeOwnedResourceRoute<SessionAnswerDto, AnswerUpdateInput>({
  // `async` so a missing id in the path is a rejected promise rather than a synchronous throw.
  update: async (_req, { textSessionService }, params, input) =>
    textSessionService.postAnswer(requireBookingId(params), input),
  updateSchema: answerUpdateSchema,
});
