'use client';

import type { OperatorSettingsDto, OutOfBoundsMentorDto } from '@devmentor/core';
import { platformSettingsUpdateSchema } from '@devmentor/core/validators/operator/platform-settings-update.schema';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  LocalTime,
  priceLabel,
} from '@devmentor/ui';
import {
  CrudForm,
  DataTable,
  ResourcePanel,
  useApiResource,
  type Column,
} from '@devmentor/ui/backend';
import { useState } from 'react';

/** Whole PLN for the form: the bounds are stored in cents and edited in whole złoty. */
function wholePln(cents: number): string {
  return String(Math.floor(cents / 100));
}

function priceCell(cents: number | null, out: boolean) {
  if (cents === null) return <span>Not set</span>;
  return <span className="flex flex-wrap items-center gap-2">
    <span>{priceLabel(cents, 'PLN')}</span>
    {out ? <Badge variant="destructive">Outside the bounds</Badge> : null}
  </span>;
}

const flaggedColumns: Column<OutOfBoundsMentorDto>[] = [
  { key: 'displayName', header: 'Mentor' },
  { key: 'slug', header: 'Page', render: (row) => row.slug ?? 'Not published' },
  {
    key: 'price25Cents',
    header: '25 minutes',
    render: (row) => priceCell(row.price25Cents, row.outOfBounds.includes('25')),
  },
  {
    key: 'price50Cents',
    header: '50 minutes',
    render: (row) => priceCell(row.price50Cents, row.outOfBounds.includes('50')),
  },
];

/**
 * The operator's price policy (E05-S02): the four bounds and the fee, and the mentors whose
 * current prices fall outside them. Saving changes the policy only — a flagged mentor keeps
 * their price until their next save, which is held to the new bounds (R08), and a fee change
 * reaches later confirmed sessions only (the split is snapshotted at confirmation).
 */
export function SettingsClient() {
  const resource = useApiResource<OperatorSettingsDto>('/api/operator/settings');
  const [saved, setSaved] = useState(false);

  return <ResourcePanel resource={resource} loadingMessage="Loading platform settings…">
    {({ settings, outOfBounds }) => <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle><h2>Price policy</h2></CardTitle>
          <CardDescription>
            Mentors set their own prices inside these bounds. The fee applies to sessions
            confirmed after you save.
          </CardDescription>
          <div className="dm-fact-chips" role="group" aria-label="Fixed platform facts">
            <Badge variant="outline">Currency: PLN</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {settings.updatedBy === null
              ? <>Default values, not changed in the product yet.</>
              : <>
                  {`Last changed by ${settings.updatedBy} on `}
                  <LocalTime
                    value={settings.updatedAt}
                    options={{ day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }}
                  />
                  .
                </>}
          </p>
        </CardHeader>
        <CardContent>
          <CrudForm
            key={settings.updatedAt}
            schema={platformSettingsUpdateSchema}
            method="PUT"
            endpoint="/api/operator/settings"
            fields={[
              { name: 'min25', label: '25-minute minimum (PLN)', type: 'number', required: true },
              { name: 'max25', label: '25-minute maximum (PLN)', type: 'number', required: true },
              { name: 'min50', label: '50-minute minimum (PLN)', type: 'number', required: true },
              { name: 'max50', label: '50-minute maximum (PLN)', type: 'number', required: true },
              {
                name: 'feePercent',
                label: 'Platform fee (%)',
                type: 'number',
                required: true,
                description: 'Whole percent from 0 to 100. Default 20.',
              },
            ]}
            initialValues={{
              min25: wholePln(settings.priceBounds.p25.minCents),
              max25: wholePln(settings.priceBounds.p25.maxCents),
              min50: wholePln(settings.priceBounds.p50.minCents),
              max50: wholePln(settings.priceBounds.p50.maxCents),
              feePercent: String(settings.feePercent),
            }}
            submitLabel="Save settings"
            onSubmittingChange={(submitting) => {
              // A new attempt retracts the last success, so a later refusal never sits
              // beside a stale "saved".
              if (submitting) setSaved(false);
            }}
            onSuccess={() => {
              setSaved(true);
              resource.reload();
            }}
          />
          {saved ? <p role="status">Settings saved.</p> : null}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle><h2>Mentors outside the bounds</h2></CardTitle>
          <CardDescription>
            Their prices are not changed here. Each one is held to the bounds on their next
            price save.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            columns={flaggedColumns}
            rows={outOfBounds}
            getRowId={(row) => row.id}
            caption="Mentors whose prices are outside the bounds"
            emptyMessage="Every mentor is inside the bounds"
            emptyDescription="Nobody's current price falls outside the policy above."
          />
        </CardContent>
      </Card>
    </div>}
  </ResourcePanel>;
}
