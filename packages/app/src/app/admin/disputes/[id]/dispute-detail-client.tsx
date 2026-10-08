'use client';

import type { OperatorDisputeDetailDto } from '@devmentor/core';
import { disputeResolveSchema } from '@devmentor/core/validators/disputes/dispute-resolve.schema';
import { DisputeDetail, SessionTranscript, type SessionMessage } from '@devmentor/ui';
import { CrudForm, ResourcePanel, useApiResource } from '@devmentor/ui/backend';
import Link from 'next/link';

export const MANUAL_REFUND_COPY = 'Recorded; refunds, if any, are done by hand in Stripe.';

export const OUTCOME_LABELS: Record<NonNullable<OperatorDisputeDetailDto['outcome']>, string> = {
  no_refund: 'No refund',
  manual_refund: 'Refund done by hand in Stripe',
};

function sessionLabel(detail: OperatorDisputeDetailDto): string {
  const startsAt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(detail.sessionStartsAt));
  return `Session between ${detail.menteeName} (mentee) and ${detail.mentorName} (mentor), ${startsAt} UTC. Raised by ${detail.raisedByName}.`;
}

function transcriptMessages(detail: OperatorDisputeDetailDto): SessionMessage[] {
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' });
  return detail.transcript.messages.map((message) => ({
    id: message.id,
    author: message.authorName,
    sentAt: message.createdAt,
    timeLabel: `${time.format(new Date(message.createdAt))} UTC`,
    body: message.body,
    delivery: 'sent',
    isOwn: false,
  }));
}

function Evidence({ detail }: { detail: OperatorDisputeDetailDto }) {
  const { answer } = detail.transcript;
  return <div className="flex flex-col gap-4">
    <SessionTranscript
      messages={transcriptMessages(detail)}
      composer={null}
      emptyMessage="Nothing was written in this session."
    />
    <section className="dm-product-prose" aria-label="Written answer">
      <h3 className="dm-product-title">Written answer</h3>
      <p>{answer === null ? 'The mentor has not posted a written answer.' : answer.body}</p>
    </section>
    {detail.history.length === 0 ? null : <section className="dm-product-prose" aria-label="Other disputes about this session">
      <h3 className="dm-product-title">Other disputes about this session</h3>
      <ul className="flex flex-col gap-2">
        {detail.history.map((entry) => <li key={entry.id}>
          <p>{entry.reason}</p>
          <p className="dm-product-muted">
            {entry.outcome === null
              ? 'Still open.'
              : `${OUTCOME_LABELS[entry.outcome]}. ${entry.outcomeNote ?? ''}`}
          </p>
        </li>)}
      </ul>
    </section>}
  </div>;
}

/**
 * One dispute for the operator (E05-S03): the session, the reason, the transcript and the
 * written answer as evidence, and — while open — the form that records the outcome. A
 * recorded outcome is shown, never re-editable here: correcting one is a by-hand act (R18).
 * Nothing on this screen moves money.
 */
export function DisputeDetailClient({ disputeId }: { disputeId: string }) {
  const resource = useApiResource<OperatorDisputeDetailDto>(
    `/api/operator/disputes/${encodeURIComponent(disputeId)}`,
  );
  return <ResourcePanel resource={resource} loadingMessage="Opening the dispute…">
    {(detail) => <DisputeDetail
      reference={detail.id.slice(0, 8)}
      state={detail.status}
      sessionLabel={sessionLabel(detail)}
      reason={detail.reason}
      outcome={detail.outcome === null
        ? undefined
        : `${OUTCOME_LABELS[detail.outcome]}. ${detail.outcomeNote ?? ''}`}
      evidence={<Evidence detail={detail} />}
      actions={detail.status === 'open'
        ? <div className="flex w-full flex-col gap-3">
            <p className="dm-product-muted">{MANUAL_REFUND_COPY}</p>
            <CrudForm
              schema={disputeResolveSchema}
              fields={[
                {
                  name: 'outcome',
                  label: 'Outcome',
                  type: 'select',
                  required: true,
                  options: [
                    { label: OUTCOME_LABELS.no_refund, value: 'no_refund' },
                    { label: OUTCOME_LABELS.manual_refund, value: 'manual_refund' },
                  ],
                },
                {
                  name: 'outcomeNote',
                  label: 'Note for both parties',
                  type: 'textarea',
                  required: true,
                  description: 'The mentee and the mentor both read this on their session page.',
                },
              ]}
              endpoint={`/api/operator/disputes/${encodeURIComponent(detail.id)}/resolve`}
              submitLabel="Record outcome"
              onSuccess={resource.reload}
              // Another operator may have recorded an outcome first; show theirs.
              onError={(error) => {
                if (error.code === 'conflict') resource.reload();
              }}
            />
          </div>
        : <div className="flex flex-col gap-2">
            <p role="status">{MANUAL_REFUND_COPY}</p>
            <Link className="underline underline-offset-4" href="/admin/disputes">Back to open disputes</Link>
          </div>}
    />}
  </ResourcePanel>;
}
