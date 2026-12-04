import { ownedAction, type OperatorDisputeSummaryDto } from '@devmentor/core';

export const dynamic = 'force-dynamic';

/** The open quality disputes, oldest first (E05-S03). Operator only. */
export const GET = ownedAction<OperatorDisputeSummaryDto[]>({
  role: 'operator',
  run: (_req, { disputeService }) => disputeService.listOpen(),
});
