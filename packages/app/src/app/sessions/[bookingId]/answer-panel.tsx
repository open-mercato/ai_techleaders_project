'use client';

import type { SessionAnswerDto, SessionWindow } from '@devmentor/core';
// The subpath, not `@devmentor/core`: the package root pulls in the container, pino and
// MikroORM, none of which can be bundled for a client component.
import { answerUpdateSchema } from '@devmentor/core/validators/sessions/answer-update.schema';
import { Button, WrittenAnswer } from '@devmentor/ui';
import { CrudForm } from '@devmentor/ui/backend';
import { useState } from 'react';

/** What the mentee reads while the answer is owed. It promises no time (R14). */
export const ANSWER_OWED_CAPTION =
  'You will get a notification when it arrives. DevMentor does not promise a time.';

/** What the mentor reads once the window has closed with nothing posted. */
export const ANSWER_MENTOR_OWED_MESSAGE = 'Your written answer is still owed.';

export interface AnswerPanelProps {
  bookingId: string;
  /** Reported by the server, never guessed here: a mentee must never be shown an editor. */
  viewerRole: 'mentee' | 'mentor';
  /** Whom the answer is from, as the viewer should read it. */
  mentorName: string;
  windowState: SessionWindow['state'];
  answer: SessionAnswerDto | null;
  answerOwed: boolean;
  timeZone: string;
  /** Called with what the server stored, so the screen shows it without waiting for a poll. */
  onPosted: (answer: SessionAnswerDto) => void;
}

/**
 * When the answer first arrived, in the viewer's zone with the zone named.
 *
 * Spaced words rather than a dot separator, per the project's design rules.
 */
export function postedLabel(postedAt: string, timeZone: string): string {
  const instant = new Date(postedAt);
  const date = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(instant);
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
  }).format(instant);
  return `Posted ${date} at ${time} ${timeZone}`;
}

function Editor({
  bookingId,
  initialBody,
  submitLabel,
  onSuccess,
  onCancel,
}: {
  bookingId: string;
  initialBody: string;
  submitLabel: string;
  onSuccess: (data: unknown) => void;
  onCancel?: () => void;
}) {
  return <CrudForm
    schema={answerUpdateSchema}
    endpoint={`/api/sessions/${encodeURIComponent(bookingId)}/answer`}
    method="PUT"
    fields={[{ name: 'body', label: 'Written answer', type: 'textarea', required: true }]}
    initialValues={{ body: initialBody }}
    submitLabel={submitLabel}
    onSuccess={onSuccess}
    onCancel={onCancel}
  />;
}

/**
 * The written answer on the session screen (#27, D05).
 *
 * One component for both sides, deciding what each may see from `viewerRole`:
 *
 * - **The mentee** never gets an editor. The panel is absent until the window closes with no
 *   answer; then it says the answer is awaited (no date, R14) until it is posted. A mentor may
 *   answer while the session is still open (edge case 2), and the mentee then reads it at once.
 * - **The mentor** gets the editor while the session is open or the answer is owed, and the
 *   posted answer with **Replace the answer** afterwards. Before the session starts the panel
 *   is absent for both, because the route refuses a post that early.
 *
* The `aria-live` region is a short status line rather than the whole panel: the panel changes
 * under a poll rather than a click, but announcing a 20,000-character answer aloud when it
 * arrives would be worse than announcing that it has.
 */
export function AnswerPanel({
  bookingId,
  viewerRole,
  mentorName,
  windowState,
  answer,
  answerOwed,
  timeZone,
  onPosted,
}: AnswerPanelProps) {
  const [replacing, setReplacing] = useState(false);
  const isMentor = viewerRole === 'mentor';

  function posted(data: unknown): void {
    setReplacing(false);
    onPosted(data as SessionAnswerDto);
  }

  const panel = (() => {
    if (windowState === 'not_started') return null;

    if (answer !== null) {
      const editing = isMentor && replacing;
      return <>
        <WrittenAnswer
          state="posted"
          mentorName={mentorName}
          body={<p className="whitespace-pre-wrap">{answer.body}</p>}
          publishedLabel={postedLabel(answer.postedAt, timeZone)}
          // While the editor is open `CrudForm` carries its own Cancel before the primary action.
          actions={isMentor && !editing
            ? <Button intent="neutral" appearance="stroke" onClick={() => setReplacing(true)}>Replace the answer</Button>
            : undefined}
        />
        {editing
          ? <Editor
              bookingId={bookingId}
              initialBody={answer.body}
              submitLabel="Replace answer"
              onSuccess={posted}
              onCancel={() => setReplacing(false)}
            />
          : null}
      </>;
    }

    if (isMentor) {
      return <section className="dm-product-panel" aria-label="Written answer">
        <h3 className="dm-product-title">Written answer</h3>
        {answerOwed
          ? <p className="dm-product-callout">{ANSWER_MENTOR_OWED_MESSAGE}</p>
          : <p className="dm-product-muted">You can post the answer now or after the session.</p>}
        <Editor bookingId={bookingId} initialBody="" submitLabel="Post answer" onSuccess={posted} />
      </section>;
    }

    if (!answerOwed) return null;
    return <WrittenAnswer
      state="owed"
      mentorName={mentorName}
      body={null}
      publishedLabel={ANSWER_OWED_CAPTION}
    />;
  })();

  const status = answer !== null
    ? 'The written answer has been posted.'
    : panel !== null && !isMentor ? 'The written answer is awaited.' : '';
  return <div>
    <p className="sr-only" aria-live="polite">{status}</p>
    {panel}
  </div>;
}
