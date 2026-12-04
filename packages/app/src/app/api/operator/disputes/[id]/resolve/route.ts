import {
  disputeResolveSchema,
  ownedAction,
  parseJsonBody,
  type OperatorDisputeDetailDto,
} from '@devmentor/core';
import { disputeIdFrom } from '../dispute-id';

export const dynamic = 'force-dynamic';

/**
 * Record the outcome of a dispute (E05-S03, D10/R09). Operator only; a party of the session
 * is refused like anyone else. `409` once the dispute is resolved: a recorded outcome is never
 * overwritten. **No money moves here** — a `manual_refund` records a refund made by hand in
 * the Stripe dashboard. Logged with ids and the outcome, never the note (R18).
 */
export const POST = ownedAction<OperatorDisputeDetailDto>({
  role: 'operator',
  run: async (req, { disputeService, logger, session }, params) => {
    const id = disputeIdFrom(params);
    const input = await parseJsonBody(req, disputeResolveSchema);
    const resolved = await disputeService.resolve(id, input);
    logger.info(
      { operatorId: (await session)?.userId, disputeId: id, outcome: input.outcome },
      'operator resolved a dispute',
    );
    return resolved;
  },
});
