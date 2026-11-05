import { type ReactNode } from 'react';
import { Card } from '../ui/card';
export interface InvitationBatchSummaryProps {
  number: number;
  sent: number;
  accepted: number;
  published: number;
  stopped?: boolean;
  pending?: boolean;
  actions?: ReactNode;
}
/** Counts and eligibility are supplied by the authorized operator service. */
export function InvitationBatchSummary({ number, sent, accepted, published, stopped = false, pending = false, actions }: InvitationBatchSummaryProps) {
  return <Card className="dm-product-panel" aria-busy={pending}><div><span className="dm-product-eyebrow">Mentor invitations</span><h2 className="dm-product-heading">Batch {number}</h2><p className="dm-product-muted">Invite up to 20 engineers. Count a published time within 14 days of accepting.</p></div><div className="dm-product-grid"><div><strong>{sent} of 20</strong><p>Invitations created</p></div><div><strong>{accepted}</strong><p>Accepted</p></div><div><strong>{published}</strong><p>Published within two weeks</p></div></div>{stopped ? <p role="alert" className="dm-product-callout">Invitations are stopped: fewer than 5 of the first 20 published within two weeks. Interview the decliners before resuming.</p> : <p role="status" className="dm-product-caption">{pending ? 'Saving invitation…' : sent === 20 ? 'This batch is full. Open the next batch when you are ready.' : sent === 0 ? 'No invitations yet. Add the first engineer below.' : `${20 - sent} places remain in this batch.`}</p>}{actions && <div className="dm-form-actions">{actions}</div>}</Card>;
}
