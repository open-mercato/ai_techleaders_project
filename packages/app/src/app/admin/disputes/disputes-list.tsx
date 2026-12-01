'use client';

import type { OperatorDisputeSummaryDto } from '@devmentor/core';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, LocalTime } from '@devmentor/ui';
import { DataTable, useApiResource, type Column } from '@devmentor/ui/backend';
import Link from 'next/link';

const WHEN = { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' } as const;

const columns: Column<OperatorDisputeSummaryDto>[] = [
  { key: 'raisedAt', header: 'Raised', render: (row) => <LocalTime value={row.raisedAt} options={WHEN} /> },
  { key: 'sessionStartsAt', header: 'Session', render: (row) => <LocalTime value={row.sessionStartsAt} options={WHEN} /> },
  { key: 'menteeName', header: 'Mentee' },
  { key: 'mentorName', header: 'Mentor' },
  { key: 'raisedByName', header: 'Raised by' },
  { key: 'reason', header: 'Reason' },
];

/**
 * The open quality disputes, oldest first (E05-S03). Each row opens the dispute, where the
 * transcript is and the outcome is recorded.
 */
export function DisputesList() {
  const resource = useApiResource<OperatorDisputeSummaryDto[]>('/api/operator/disputes');
  return <Card>
    <CardHeader>
      <CardTitle><h2>Open disputes</h2></CardTitle>
      <CardDescription>
        Read the transcript, then record an outcome both parties will see. Refunds, if any, are
        done by hand in Stripe.
      </CardDescription>
    </CardHeader>
    <CardContent>
      <DataTable
        columns={columns}
        rows={resource.data}
        loading={resource.loading}
        error={resource.error ?? null}
        onRetry={resource.reload}
        getRowId={(row) => row.id}
        caption="Open quality disputes"
        emptyMessage="No open disputes"
        emptyDescription="When a mentee or a mentor raises one, it appears here."
        rowActions={(row) => <Link
          className="underline underline-offset-4"
          href={`/admin/disputes/${encodeURIComponent(row.id)}`}
          aria-label={`Open the dispute raised by ${row.raisedByName}`}
        >Open</Link>}
      />
    </CardContent>
  </Card>;
}
