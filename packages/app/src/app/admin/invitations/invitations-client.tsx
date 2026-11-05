'use client';

import type {
  BatchOverview,
  BatchReport,
  BatchSummary,
  CreatedBatchInvitation,
  InvitationReportRow,
} from '@devmentor/core';
import {
  INVITATION_STACK_TAG_OPTIONS,
  invitationCreateSchema,
} from '@devmentor/core/validators/invitations/invitation-create.schema';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  LocalTime,
  TechnologyChips,
} from '@devmentor/ui';
import {
  CrudForm,
  DataTable,
  EmptyState,
  ResourcePanel,
  useApiResource,
  WorkflowAction,
  type Column,
} from '@devmentor/ui/backend';
import { useState } from 'react';

/** R17. Mirrors `INVITATION_BATCH_SIZE` in core, which a client bundle may not import. */
export const BATCH_SIZE = 20;

export const STOPPED_COPY =
  'Invitations are stopped: fewer than 5 of the first 20 published within two weeks; ' +
  'interview the decliners first.';

/** The batch's count line, as one string so it reads as one phrase (see `.ai/lessons.md`). */
export function countLine({ sent, accepted, published }: BatchSummary['counts']): string {
  return `${sent} of ${BATCH_SIZE} sent, ${accepted} accepted, ${published} published within two weeks`;
}

const STATE_LABELS: Record<InvitationReportRow['state'], string> = {
  pending: 'Pending',
  expired: 'Expired',
  revoked: 'Revoked',
  accepted: 'Accepted',
};

const PUBLISHED_LABELS: Record<NonNullable<InvitationReportRow['published']>, string> = {
  yes: 'Yes',
  no: 'No',
  pending: 'Not yet',
};

const DATE_OPTIONS = { day: 'numeric', month: 'long', year: 'numeric' } as const;

function date(value: string | null) {
  return value === null ? <span>Not set</span> : <LocalTime value={value} options={DATE_OPTIONS} />;
}

const columns: Column<InvitationReportRow>[] = [
  { key: 'email', header: 'Email' },
  {
    key: 'stackTags',
    header: 'Technologies',
    render: (row) => <TechnologyChips stacks={[...row.stackTags]} label={`Technologies for ${row.email}`} />,
  },
  {
    key: 'state',
    header: 'State',
    render: (row) => <Badge variant="outline">{STATE_LABELS[row.state]}</Badge>,
  },
  { key: 'acceptedAt', header: 'Accepted', render: (row) => date(row.acceptedAt) },
  { key: 'publishDueAt', header: 'Publish by', render: (row) => date(row.publishDueAt) },
  {
    key: 'published',
    header: 'Published',
    render: (row) =>
      row.published === null ? <span>Not accepted</span> : PUBLISHED_LABELS[row.published],
  },
];

/** One batch: heading, count line and its report rows (fetched through the operator route). */
function BatchSection({ batch }: { batch: BatchSummary }) {
  const report = useApiResource<BatchReport>(`/api/operator/invitations?batch=${batch.id}`);
  const label = `Batch ${batch.number}`;
  return <Card>
    <CardHeader>
      <CardTitle><h2>{label}</h2></CardTitle>
      <CardDescription>{countLine(batch.counts)}</CardDescription>
    </CardHeader>
    <CardContent>
      <DataTable
        columns={columns}
        rows={report.data?.rows}
        loading={report.loading}
        error={report.error ?? null}
        onRetry={report.reload}
        getRowId={(row) => row.id}
        caption={`Invitations in ${label}`}
        emptyMessage="No invitations in this batch yet"
        emptyDescription="Invite the first engineer with the form above."
      />
    </CardContent>
  </Card>;
}

/** The single-use link, shown once right after creation and never again. */
function CreatedLink({ created, onDone }: { created: CreatedBatchInvitation; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  return <Alert role="status">
    <AlertTitle>{`Invitation created for ${created.email}`}</AlertTitle>
    <AlertDescription className="flex flex-col gap-3">
      <p>
        {created.emailSent
          ? 'We emailed this link. It is shown here once and will not be shown again.'
          : 'The email could not be sent. Copy this link and deliver it by hand: it is shown once and will not be shown again.'}
      </p>
      <input
        className="w-full rounded-md border px-2 py-1 font-mono text-sm"
        readOnly
        aria-label="Invitation link"
        value={created.link}
        onFocus={(event) => event.currentTarget.select()}
      />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>Done</Button>
        <Button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(created.link).then(() => setCopied(true));
          }}
        >
          {copied ? 'Copied' : 'Copy link'}
        </Button>
      </div>
    </AlertDescription>
  </Alert>;
}

function InviteForm({ batch, onCreated }: { batch: BatchSummary; onCreated: (created: CreatedBatchInvitation) => void }) {
  return <Card>
    <CardHeader>
      <CardTitle><h2>Invite a mentor</h2></CardTitle>
      <CardDescription>
        {`${BATCH_SIZE - batch.counts.sent} places left in Batch ${batch.number}. The link works once.`}
      </CardDescription>
    </CardHeader>
    <CardContent>
      <CrudForm
        schema={invitationCreateSchema}
        fields={[
          {
            name: 'batchId',
            label: 'Batch',
            type: 'select',
            required: true,
            options: [{ label: `Batch ${batch.number}`, value: batch.id }],
          },
          { name: 'email', label: 'Email', type: 'email', required: true, autoComplete: 'off' },
          {
            name: 'stackTags',
            label: 'Technologies',
            type: 'multiselect',
            required: true,
            description: 'Choose at least one.',
            options: INVITATION_STACK_TAG_OPTIONS.map((tag) => ({ label: tag, value: tag })),
          },
        ]}
        endpoint="/api/operator/invitations"
        initialValues={{ batchId: batch.id }}
        submitLabel="Create invitation"
        onSuccess={(data) => onCreated(data as CreatedBatchInvitation)}
      />
    </CardContent>
  </Card>;
}

function OpenBatch({ next, onOpened }: { next: number; onOpened: () => void }) {
  return <div className="flex flex-wrap items-center justify-end gap-3">
    <WorkflowAction
      endpoint="/api/operator/invitation-batches"
      label={`Open batch ${next}`}
      onSuccess={onOpened}
    />
  </div>;
}

/**
 * The operator's invitation workspace (E05-S01). The newest batch takes new invitations while
 * it has a free seat; when it is full, opening the next one is a separate, deliberate act
 * (R17). While the D18 stop holds, neither the form nor the open action is rendered — the
 * service refuses them anyway, and a screen that offered them would only invite a 409.
 */
export function InvitationsClient() {
  const overview = useApiResource<BatchOverview>('/api/operator/invitation-batches');
  const [created, setCreated] = useState<CreatedBatchInvitation | null>(null);
  // Bumped after every change so each batch section remounts and re-reads its report.
  const [version, setVersion] = useState(0);

  function changed() {
    setVersion((value) => value + 1);
    overview.reload();
  }

  return <ResourcePanel resource={overview} loadingMessage="Loading invitation batches…">
    {({ batches, stop }) => {
      // Batch 0 holds the by-hand invitations from before batches and takes no new ones.
      const newest = batches[0]?.number === 0 ? undefined : batches[0];
      const next = Math.max(0, ...batches.map((batch) => batch.number)) + 1;
      return <div className="flex flex-col gap-6">
        {stop.stopped
          ? <Alert variant="destructive" role="alert">
              <AlertTitle>Invitations are stopped</AlertTitle>
              <AlertDescription>{STOPPED_COPY}</AlertDescription>
            </Alert>
          : null}
        {created === null ? null : <CreatedLink created={created} onDone={() => setCreated(null)} />}
        {stop.stopped
          ? null
          : newest !== undefined && newest.counts.sent < BATCH_SIZE
            ? <InviteForm
                key={`${newest.id}:${version}`}
                batch={newest}
                onCreated={(result) => {
                  setCreated(result);
                  changed();
                }}
              />
            : newest === undefined
              ? <EmptyState
                  title={batches.length === 0 ? 'No invitation batches yet' : 'No batch is open'}
                  description="Open batch 1 to start inviting mentors, up to 20 per batch."
                  action={<OpenBatch next={next} onOpened={changed} />}
                />
              : <Card>
                  <CardHeader>
                    <CardTitle><h2>{`Batch ${newest.number} is full`}</h2></CardTitle>
                    <CardDescription>
                      Opening the next batch is a separate decision. Check this batch&apos;s report first.
                    </CardDescription>
                  </CardHeader>
                  <CardContent><OpenBatch next={next} onOpened={changed} /></CardContent>
                </Card>}
        {batches.map((batch) => <BatchSection key={`${batch.id}:${version}`} batch={batch} />)}
      </div>;
    }}
  </ResourcePanel>;
}
