import {
  BadRequestError,
  invitationCreateSchema,
  invitationReportQuerySchema,
  ownedAction,
  parseJsonBody,
  type BatchReport,
  type CreatedBatchInvitation,
} from '@devmentor/core';
export const dynamic = 'force-dynamic';

/**
 * One batch's invitations (E05-S01). Operator only.
 *
 * `GET ?batch=<id>` is the two-week publish report: `400` for a missing or malformed id,
 * `404` for an unknown batch. `POST` creates one invitation in a batch; the response
 * carries the single-use link — shown once, never stored — and whether the email went out.
 * The log line names ids only: the link is a live credential and never reaches a log.
 */
export const GET = ownedAction<BatchReport>({
  role: 'operator',
  run: (req, { invitationService }) => {
    const parsed = invitationReportQuerySchema.safeParse({
      batch: new URL(req.url).searchParams.get('batch'),
    });
    if (!parsed.success) {
      throw new BadRequestError('Pass the batch to report on as ?batch=<id>.');
    }
    return invitationService.report(parsed.data.batch);
  },
});

export const POST = ownedAction<CreatedBatchInvitation>({
  role: 'operator',
  run: async (req, { invitationService, logger, session }) => {
    const { batchId, email, stackTags } = await parseJsonBody(req, invitationCreateSchema);
    const created = await invitationService.createInBatch(batchId, { email, stackTags });
    logger.info(
      {
        operatorId: (await session)?.userId,
        batchId,
        invitationId: created.id,
        emailSent: created.emailSent,
      },
      'operator created an invitation',
    );
    return created;
  },
});
