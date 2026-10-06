'use client';

import type { NoteDeclineCountDto } from '@devmentor/core';
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@devmentor/ui';
import { DataTable, type Column } from '@devmentor/ui/backend';

/**
 * D20's revisit trigger is a note "declined more than once in a row": the count is the signal
 * the operator reads here, and a count of two or more is the one worth a second look.
 */
export const REPEATED_DECLINE_THRESHOLD = 2;

export const SESSION_NOTES_EMPTY_COPY = 'No session note has been declined.';

/** The session's start in UTC, spelled out, so the operator reads one unambiguous instant. */
export function startedLabel(startsAt: string): string {
  const instant = new Date(startsAt);
  const date = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(instant);
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    hour: '2-digit',
    minute: '2-digit',
  }).format(instant);
  return `${date} at ${time} UTC`;
}

const columns: Column<NoteDeclineCountDto>[] = [
  { key: 'session', header: 'Session', render: (row) => startedLabel(row.startsAt) },
  { key: 'mentorName', header: 'Mentor' },
  { key: 'menteeName', header: 'Mentee' },
  {
    key: 'declineCount',
    header: 'Declined',
    render: (row) => <>
      {/* One text node: two adjacent expressions render as two nodes and read as "2times". */}
      <span>{`${row.declineCount} ${row.declineCount === 1 ? 'time' : 'times'}`}</span>
      {row.declineCount >= REPEATED_DECLINE_THRESHOLD
        ? <>{' '}<Badge variant="destructive">Declined more than once</Badge></>
        : null}
    </>,
  },
];

/**
 * Per-session decline counts (#29, D20): **numbers and names only.** The note and the mentee's
 * comment are private to the session's two parties (R02), so nothing here — and nothing the
 * service behind it selects — could carry them. Reading a note takes being one of its parties.
 *
 * It renders through `DataTable` like every other list screen in the product, which is also
 * what gives it the empty state, the table caption and the scrollable region on a narrow
 * viewport. `DataTable` is a Client Component and its `render` columns are functions, so this
 * file carries `'use client'` and `page.tsx` above it stays the Server Component that enforces
 * the operator role and hands down the already-read, serialisable counts — the arrangement
 * `/admin/users` uses.
 */
export function SessionNotes({ counts }: { counts: NoteDeclineCountDto[] }) {
  return <Card>
    <CardHeader>
      <CardTitle>Declined notes</CardTitle>
      <CardDescription>
        How many times each session&apos;s note was declined. The notes themselves stay private to
        the mentor and the mentee.
      </CardDescription>
    </CardHeader>
    <CardContent>
      <DataTable
        columns={columns}
        rows={counts}
        getRowId={(row) => row.bookingId}
        caption="Sessions whose note was declined"
        emptyMessage="Session notes"
        emptyDescription={SESSION_NOTES_EMPTY_COPY}
      />
    </CardContent>
  </Card>;
}
