import { ownedAction, type OperatorDisputeDetailDto } from '@devmentor/core';
import { disputeIdFrom } from './dispute-id';

export const dynamic = 'force-dynamic';

/**
 * One dispute with its session and transcript (E05-S03). Operator only. This is the only
 * route that reaches the operator transcript read, which `404`s any session that was never
 * disputed — the documented scoping exception does not become a transcript browser.
 */
export const GET = ownedAction<OperatorDisputeDetailDto>({
  role: 'operator',
  run: (_req, { disputeService }, params) => disputeService.getForOperator(disputeIdFrom(params)),
});
