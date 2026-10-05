import type { NoteDeclineCountDto } from '@devmentor/core';
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@devmentor/ui';
import { EmptyState } from '@devmentor/ui/backend';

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

/**
 * Per-session decline counts (#29, D20): **numbers and names only.** The note and the mentee's
 * comment are private to the session's two parties (R02), so nothing here — and nothing the
 * service behind it selects — could carry them. Reading a note takes being one of its parties.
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
      {counts.length === 0
        ? <EmptyState title="Session notes" description={SESSION_NOTES_EMPTY_COPY} />
        : <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th scope="col" className="py-2 pr-4 font-medium">Session</th>
                <th scope="col" className="py-2 pr-4 font-medium">Mentor</th>
                <th scope="col" className="py-2 pr-4 font-medium">Mentee</th>
                <th scope="col" className="py-2 font-medium">Declined</th>
              </tr>
            </thead>
            <tbody>
              {counts.map((row) => <tr key={row.bookingId}>
                <td className="py-2 pr-4">{startedLabel(row.startsAt)}</td>
                <td className="py-2 pr-4">{row.mentorName}</td>
                <td className="py-2 pr-4">{row.menteeName}</td>
                <td className="py-2">
                  {/* One text node: two adjacent expressions render as two nodes and read as "2times". */}
                  <span>{`${row.declineCount} ${row.declineCount === 1 ? 'time' : 'times'}`}</span>
                  {row.declineCount >= REPEATED_DECLINE_THRESHOLD
                    ? <>{' '}<Badge variant="destructive">Declined more than once</Badge></>
                    : null}
                </td>
              </tr>)}
            </tbody>
          </table>}
    </CardContent>
  </Card>;
}
