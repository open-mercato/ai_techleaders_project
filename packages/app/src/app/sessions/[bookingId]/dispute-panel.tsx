'use client';

import type { DisputeDto, SessionWindowState } from '@devmentor/core';
import { disputeCreateSchema } from '@devmentor/core/validators/disputes/dispute-create.schema';
import { Button } from '@devmentor/ui';
import { CrudForm, ErrorMessage, LoadingMessage, useApiResource } from '@devmentor/ui/backend';
import { useState } from 'react';

export const DISPUTE_OUTCOME_LABELS: Record<NonNullable<DisputeDto['outcome']>, string> = {
  no_refund: 'No refund',
  manual_refund: 'Refunded by hand by the DevMentor team',
};

export interface DisputePanelProps {
  bookingId: string;
  windowState: SessionWindowState;
  timeZone: string;
}

function dateLabel(value: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));
}

/**
 * Collapsed by default: a session screen is the parties' private exchange, and the mentee's
 * view of it deliberately has no editable field of its own (the integration suite asserts
 * that). The form appears only when a party chooses to raise a dispute.
 */
function RaiseForm({ bookingId, onRaised }: { bookingId: string; onRaised: () => void }) {
  const [open, setOpen] = useState(false);
  return <section className="dm-product-panel" aria-label="Raise a dispute">
    <h3 className="dm-product-title">Something went wrong?</h3>
    <p className="dm-product-muted">
      If the session did not deliver what you booked, tell the DevMentor team. They read the
      transcript and record an outcome you will both see here. Nothing is refunded automatically.
    </p>
    {!open
      ? <div className="flex justify-end">
          <Button type="button" variant="outline" aria-expanded={false} onClick={() => setOpen(true)}>
            Raise a dispute
          </Button>
        </div>
      : <CrudForm
      schema={disputeCreateSchema}
      fields={[{ name: 'reason', label: 'What went wrong?', type: 'textarea', required: true }]}
      fixedValues={{ bookingId }}
      endpoint="/api/disputes"
      submitLabel="Send the dispute"
      onSuccess={onRaised}
      // The other party may have raised one first; show it rather than a dead form.
      onError={(error) => {
        if (error.code === 'conflict') onRaised();
      }}
    />}
  </section>;
}

/**
 * A quality dispute on the session screen (E05-S03, D10/R09), for both parties.
 *
 * Once the session has started, either party may raise one. While it is open both see that
 * the team is reviewing it; once resolved both see the outcome and its note. A new dispute may
 * be raised after a resolution — the database only forbids two open at once. Before the start
 * the panel is absent: a quality dispute is about a session that took place.
 */
export function DisputePanel({ bookingId, windowState, timeZone }: DisputePanelProps) {
  const resource = useApiResource<DisputeDto | null>(
    `/api/disputes?booking=${encodeURIComponent(bookingId)}`,
  );
  if (resource.loading) return <LoadingMessage message="Checking for a dispute" />;
  if (resource.error !== undefined) return <ErrorMessage message={resource.error} />;
  const dispute = resource.data ?? null;
  const raise = windowState === 'not_started'
    ? null
    : <RaiseForm bookingId={bookingId} onRaised={resource.reload} />;

  if (dispute === null) return raise;
  if (dispute.status === 'open') {
    return <section className="dm-product-panel" aria-label="Dispute">
      <h3 className="dm-product-title">Dispute under review</h3>
      <p className="dm-product-callout">
        {`A dispute about this session was raised on ${dateLabel(dispute.raisedAt, timeZone)}. The DevMentor team is reviewing the transcript and will record an outcome here.`}
      </p>
      <p>{`Reason given: ${dispute.reason}`}</p>
    </section>;
  }
  return <>
    <section className="dm-product-panel" aria-label="Dispute outcome">
      <h3 className="dm-product-title">Dispute resolved</h3>
      <p className="dm-product-muted">{`Reason given: ${dispute.reason}`}</p>
      <p className="dm-product-callout">
        {`Outcome: ${DISPUTE_OUTCOME_LABELS[dispute.outcome as NonNullable<DisputeDto['outcome']>]}`}
      </p>
      <p>{dispute.outcomeNote}</p>
      <p className="dm-product-muted">
        {`Recorded on ${dateLabel(dispute.resolvedAt as string, timeZone)}.`}
      </p>
    </section>
    {raise}
  </>;
}
