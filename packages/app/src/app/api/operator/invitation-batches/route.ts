import { ownedAction, type BatchOverview, type OpenedBatch } from '@devmentor/core';

export const dynamic = 'force-dynamic';

/**
 * Invitation batches (E05-S01). Operator only.
 *
 * `GET` lists every batch newest first with its count line, plus the D18 stop. `POST`
 * opens the next batch — a deliberate act (R17), refused with `409` while invitations are
 * stopped. It takes no body: the number is the service's to assign. Logged, because opening
 * a batch is an attributable operator decision (R18).
 */
export const GET = ownedAction<BatchOverview>({
  role: 'operator',
  run: (_req, { invitationService }) => invitationService.listBatches(),
});

export const POST = ownedAction<OpenedBatch>({
  role: 'operator',
  run: async (_req, { invitationService, logger, session }) => {
    const opened = await invitationService.openBatch();
    logger.info(
      { operatorId: (await session)?.userId, batchId: opened.id, number: opened.number },
      'operator opened an invitation batch',
    );
    return opened;
  },
});
