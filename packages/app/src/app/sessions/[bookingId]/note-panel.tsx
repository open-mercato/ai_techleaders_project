'use client';

import type { NoteVersionDto, NoteViewDto } from '@devmentor/core';
// The subpath, not `@devmentor/core`: the package root pulls in the container, pino and
// MikroORM, none of which can be bundled for a client component.
import { noteDeclineSchema } from '@devmentor/core/validators/notes/note-decline.schema';
import { noteDraftSchema } from '@devmentor/core/validators/notes/note-draft.schema';
import { Button, NoteReview, VersionHistory, type NoteVersion } from '@devmentor/ui';
import {
  CrudForm,
  EmptyState,
  ErrorMessage,
  LoadingMessage,
  WorkflowAction,
  useApiResource,
} from '@devmentor/ui/backend';
import { useState } from 'react';

/** What the mentor reads until the written answer exists (D05 orders the answer first). */
export const NOTE_ANSWER_FIRST_COPY = 'The written answer comes first.';
export const NOTE_ANSWER_FIRST_DETAIL =
  'Post the written answer above, then you can draft your private note about this session.';

/** What the mentee reads while no sent note awaits them. An unsent draft is invisible (R12). */
export const NOTE_NOTHING_AWAITS_COPY = 'Nothing awaits your approval.';

export interface NotePanelProps {
  bookingId: string;
  /** Reported by the server, never guessed here: a mentee must never be shown an editor. */
  viewerRole: 'mentee' | 'mentor';
  /** Whom the note is from, as the viewer should read it. */
  mentorName: string;
  /** Whether the written answer exists; the note is written about it, and comes second. */
  answerPosted: boolean;
  timeZone: string;
  /** How often to re-read the note while it is unsettled. */
  pollMs: number;
}

type NoteState = 'draft' | 'awaiting-approval' | 'approved' | 'declined';

function noteState(version: NoteVersionDto): NoteState {
  return version.status === 'awaiting_approval' ? 'awaiting-approval' : version.status;
}

/** When a version was sent, in the viewer's zone with the zone named. No dot separators. */
export function sentLabel(sentAt: string | null, timeZone: string): string {
  if (sentAt === null) return 'Not sent yet';
  const instant = new Date(sentAt);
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
  return `Sent ${date} at ${time} ${timeZone}`;
}

function detailFor(version: NoteVersionDto): string {
  if (version.status === 'declined') {
    return version.declineComment ?? 'The mentee asked for changes.';
  }
  if (version.status === 'approved') return 'Approved by the mentee.';
  if (version.status === 'awaiting_approval') return "Waiting for the mentee's decision.";
  return 'Saved as a draft.';
}

/**
 * Whether anything about the note can still change for this viewer.
 *
 * Only an approved note is settled. A mentee with no sent note is still waiting for one, and a
 * mentor with a draft or a sent version may be waiting on the mentee, so those keep polling at
 * the slower cadence; a settled note costs no requests.
 */
export function noteUnsettled(view: NoteViewDto | undefined): boolean {
  return view === undefined || view.current?.status !== 'approved';
}

/**
 * The mentee's decision on a sent note (R12): approve it in full, or decline it with a comment.
 *
 * **Approve is confirmed, and says what it does before it is pressed**: an approval is terminal
 * (edge case 13), so a bare button would make a mis-click unrecoverable. **Decline is a form**, so
 * the mandatory comment arrives as a field error on the control that needs it rather than as a
 * banner. In both, Cancel comes before the primary action. There is no control for the note text
 * anywhere in this component: the mentee approves or declines exactly what they were shown.
 */
function MenteeDecision({
  endpoint,
  onDecided,
}: {
  endpoint: string;
  onDecided: (notice: string) => void;
}) {
  const [mode, setMode] = useState<'choosing' | 'confirming' | 'declining'>('choosing');
  if (mode === 'declining') {
    return <CrudForm
      schema={noteDeclineSchema}
      endpoint={`${endpoint}/decline`}
      method="POST"
      fields={[{ name: 'comment', label: 'What should change?', type: 'textarea', required: true }]}
      submitLabel="Decline note"
      onCancel={() => setMode('choosing')}
      onSuccess={() => onDecided('Note declined. Your mentor will redraft it.')}
    />;
  }
  if (mode === 'confirming') {
    return <>
      <p className="dm-product-callout">
        Approving is final. The note stays private to you and your mentor, and neither of you can
        change it afterwards.
      </p>
      <Button type="button" variant="ghost" onClick={() => setMode('choosing')}>Cancel</Button>
      <WorkflowAction
        endpoint={`${endpoint}/approve`}
        label="Yes, approve this note"
        pendingLabel="Approving"
        onSuccess={() => onDecided('Note approved.')}
      />
    </>;
  }
  return <>
    <Button type="button" variant="outline" onClick={() => setMode('declining')}>
      Decline with a comment
    </Button>
    <Button type="button" onClick={() => setMode('confirming')}>Approve note</Button>
  </>;
}

/** What the live region announces when a poll, rather than a click, changes the note. */
function statusFor(current: NoteVersionDto | null, isMentor: boolean): string {
  if (current === null) return '';
  if (current.status === 'awaiting_approval') {
    return isMentor
      ? "The note is waiting for the mentee's decision."
      : 'A note is waiting for your approval.';
  }
  if (current.status === 'declined') {
    return isMentor
      ? 'The mentee asked for changes. Redraft the note below.'
      : "You asked for changes. The note is waiting for your mentor's redraft.";
  }
  return '';
}

function Loaded({
  bookingId,
  view,
  viewerRole,
  mentorName,
  timeZone,
  reload,
}: Pick<NotePanelProps, 'bookingId' | 'viewerRole' | 'mentorName' | 'timeZone'> & {
  view: NoteViewDto;
  reload: () => void;
}) {
  const [notice, setNotice] = useState('');
  const { current } = view;
  const isMentor = viewerRole === 'mentor';
  const endpoint = `/api/notes/${encodeURIComponent(bookingId)}`;

  const history: NoteVersion[] = view.history.map((version) => ({
    version: version.version,
    author: mentorName,
    updatedAt: version.decidedAt ?? version.sentAt ?? version.updatedAt,
    dateLabel: sentLabel(version.sentAt, timeZone),
    state: noteState(version),
    detail: detailFor(version),
  }));

  const body = (() => {
    if (current === null) {
      if (!isMentor) {
        return <EmptyState title="Session note" description={NOTE_NOTHING_AWAITS_COPY} />;
      }
      if (!view.canDraft) return null;
    }
    // A declined version is never edited: the mentor sees the mentee's comment against it and
    // redrafts as a new version (R12), prefilled with the refused text so nothing is retyped.
    if (isMentor && view.canDraft && current?.status === 'declined') {
      return <NoteReview
        title="Session note"
        version={current.version}
        state="declined"
        author={mentorName}
        updatedLabel={sentLabel(current.sentAt, timeZone)}
        declineComment={current.declineComment ?? undefined}
        body={<p className="whitespace-pre-wrap">{current.body}</p>}
        actions={<CrudForm
          key={`redraft-${current.id}`}
          schema={noteDraftSchema}
          endpoint={endpoint}
          method="PUT"
          fields={[{
            name: 'body',
            label: `Redraft as version ${current.version + 1}`,
            type: 'textarea',
            required: true,
          }]}
          initialValues={{ body: current.body }}
          submitLabel="Save redraft"
          onSuccess={() => { setNotice('Redraft saved.'); reload(); }}
        />}
      />;
    }
    // The mentor edits a draft in place, and nobody edits anything else: the mentee gets no
    // control for the note text in any state (R12).
    if (isMentor && view.canDraft) {
      const saved = current?.status === 'draft' ? current : null;
      return <NoteReview
        title="Session note"
        version={saved?.version ?? 1}
        state="draft"
        author={mentorName}
        updatedLabel={sentLabel(null, timeZone)}
        body={<CrudForm
          // Re-created when a different draft arrives, so the box never shows a stale body.
          key={saved?.id ?? 'new'}
          schema={noteDraftSchema}
          endpoint={endpoint}
          method="PUT"
          fields={[{ name: 'body', label: 'Private session note', type: 'textarea', required: true }]}
          initialValues={{ body: saved?.body ?? '' }}
          submitLabel="Save draft"
          onSuccess={() => { setNotice('Draft saved.'); reload(); }}
        />}
        actions={saved === null
          ? undefined
          : <WorkflowAction
              endpoint={`${endpoint}/send`}
              label="Send for approval"
              pendingLabel="Sending"
              onSuccess={() => { setNotice('Sent for approval.'); reload(); }}
            />}
      />;
    }
    // `current` is non-null here: a null `current` returned above for the mentee, and for a
    // mentor who cannot draft.
    const shown = current as NoteVersionDto;
    return <NoteReview
      title="Session note"
      version={shown.version}
      state={noteState(shown)}
      author={mentorName}
      updatedLabel={sentLabel(shown.sentAt, timeZone)}
      declineComment={shown.declineComment ?? undefined}
      body={<p className="whitespace-pre-wrap">{shown.body}</p>}
      actions={!isMentor && shown.status === 'awaiting_approval'
        ? <MenteeDecision
            endpoint={endpoint}
            onDecided={(message) => { setNotice(message); reload(); }}
          />
        : undefined}
    />;
  })();

  const status = statusFor(current, isMentor);

  return <div>
    <p className="sr-only" aria-live="polite">{notice === '' ? status : notice}</p>
    {body}
    {view.history.length > 1 ? <VersionHistory versions={history} /> : null}
  </div>;
}

function NoteResource(props: Omit<NotePanelProps, 'answerPosted'>) {
  const resource = useApiResource<NoteViewDto>(`/api/notes/${encodeURIComponent(props.bookingId)}`, {
    pollMs: props.pollMs,
    pollWhile: noteUnsettled,
  });
  if (resource.loading) return <LoadingMessage message="Opening the session note" />;
  if (resource.error !== undefined || resource.data === undefined) {
    return <ErrorMessage message={resource.error ?? 'We could not open the session note.'} />;
  }
  return <Loaded
    bookingId={props.bookingId}
    view={resource.data}
    viewerRole={props.viewerRole}
    mentorName={props.mentorName}
    timeZone={props.timeZone}
    reload={resource.reload}
  />;
}

/**
 * The private session note on the session screen (#28, R12).
 *
 * One component for both sides, deciding what each may see from `viewerRole`:
 *
 * - **The mentee** never gets an editor, in any state — the absence is the feature, and the
 *   integration suite asserts the accessibility snapshot carries no textbox for the note. Until
 *   a note is sent the panel is absent while the answer is missing and otherwise says nothing
 *   awaits them; an unsent draft is the mentor working and is never shown.
 * - **The mentor** is told the written answer comes first until it exists, then gets a draft
 *   editor with **Save draft** and **Send for approval**. A sent version is read-only for both
 *   until the mentee decides (Q4).
 *
 * The note is its own polled resource, mounted only when there is something to ask for: a
 * mentee with no answer would otherwise poll a route that has nothing to show. A settled note
 * costs no requests.
 */
export function NotePanel({ answerPosted, ...rest }: NotePanelProps) {
  if (!answerPosted) {
    if (rest.viewerRole === 'mentee') return null;
    return <section className="dm-product-panel" aria-label="Session note">
      <h3 className="dm-product-title">Session note</h3>
      <p className="dm-product-callout">{NOTE_ANSWER_FIRST_COPY}</p>
      <p className="dm-product-muted">{NOTE_ANSWER_FIRST_DETAIL}</p>
    </section>;
  }
  return <NoteResource {...rest} />;
}
