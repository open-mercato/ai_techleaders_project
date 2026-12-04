import {
  BadRequestError,
  disputeBookingQuerySchema,
  disputeCreateSchema,
  ownedAction,
  parseJsonBody,
  type DisputeDto,
} from '@devmentor/core';

export const dynamic = 'force-dynamic';

/**
 * Quality disputes, as the two parties of a session see them (E05-S03, D10/R09).
 *
 * No route role: either party may act, and the service answers the party question (403 for
 * anyone else) before it says anything about the session's state. `GET ?booking=<id>` is the
 * session's latest dispute, or `null`; `400` without a well-formed id. `POST` raises one —
 * `409` before the session starts, for a session that is not confirmed, or when one is
 * already open. The log line carries ids, never the reason.
 */
export const GET = ownedAction<DisputeDto | null>({
  run: (req, { disputeService }) => {
    const parsed = disputeBookingQuerySchema.safeParse({
      booking: new URL(req.url).searchParams.get('booking'),
    });
    if (!parsed.success) {
      throw new BadRequestError('Pass the session as ?booking=<id>.');
    }
    return disputeService.forBooking(parsed.data.booking);
  },
});

export const POST = ownedAction<DisputeDto>({
  run: async (req, { disputeService, logger }) => {
    const input = await parseJsonBody(req, disputeCreateSchema);
    const dispute = await disputeService.raise(input);
    logger.info(
      { disputeId: dispute.id, bookingId: dispute.bookingId, raisedBy: dispute.raisedBy },
      'disputes.dispute.raised',
    );
    return dispute;
  },
});
