'use client';

import type {
  SessionAnswerDto,
  SessionMessageDto,
  SessionViewDto,
  SessionWindow,
} from '@devmentor/core';
import {
  Button,
  SESSION_IS_TEXT_MESSAGE,
  SessionComposer,
  SessionComposerClosed,
  SessionHeader,
  SessionTranscript,
  type SessionMessage,
} from '@devmentor/ui';
import { ErrorMessage, LoadingMessage, apiCall, useApiResource } from '@devmentor/ui/backend';
import Link from 'next/link';
import { useState } from 'react';
import { useViewerTimeZone } from '../../../components/sessions-list';
import { AnswerPanel } from './answer-panel';
import { DisputePanel } from './dispute-panel';
import { NotePanel } from './note-panel';

/**
 * How often an unfinished session re-reads itself.
 *
 * Five seconds is a visible delay in a live exchange, and it is what a project with no
 * websocket and no worker can honestly offer (`AGENTS.md`). R14 already promises nothing about
 * how soon an answer arrives, so the product does not contradict itself by saying it.
 */
export const SESSION_POLL_MS = 5_000;

/**
 * How often an ended session re-reads itself while something is still outstanding.
 *
 * The window is over, so what the screen is waiting for is a person writing prose, not a
 * message being typed; thirty seconds is honest about that. Nobody has to sit on the page
 * either way, because the notification and its email are what actually tell a party.
 */
export const SETTLING_POLL_MS = 30_000;

/**
 * The cadence a session should poll at, or `null` when nothing is left to wait for.
 *
 * Five seconds while the window has not ended, so the composer opens and the exchange arrives
 * on its own. Once it has ended the only outstanding thing is the written answer, and a
 * session whose answer is posted is settled: it costs no further requests.
 */
export function pollIntervalFor(view: SessionViewDto): number | null {
  if (view.window.state !== 'ended') return SESSION_POLL_MS;
  return view.answerOwed ? SETTLING_POLL_MS : null;
}

/** The design system's chip vocabulary for the three window states the server reports. */
export function headerState(state: SessionWindow['state']): 'upcoming' | 'open' | 'ended' {
  if (state === 'not_started') return 'upcoming';
  if (state === 'open') return 'open';
  return 'ended';
}

function dateFormat(timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

function timeFormat(timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' });
}

/**
 * The whole window on one line, in the viewer's zone, with the zone named.
 *
 * Facts are separated by spacing rather than by a dot or a middle dot, which this project's
 * design rules forbid as inline separators.
 */
export function scheduleLabel(window: SessionWindow, timeZone: string): string {
  const date = dateFormat(timeZone);
  const time = timeFormat(timeZone);
  const startsAt = new Date(window.startsAt);
  return `${date.format(startsAt)} ${time.format(startsAt)} to ${time.format(new Date(window.endsAt))} ${timeZone}`;
}

/**
 * Why the composer is closed, or `undefined` while the session is open.
 *
 * Neither sentence repeats the schedule the header already carries, and neither says how soon
 * the written answer arrives (R14). The ended copy is written to be true for both parties
 * rather than addressed to one of them, because one screen serves both sides.
 */
export function closedReason(state: SessionWindow['state']): string | undefined {
  if (state === 'not_started') return 'You can write here once the session starts.';
  if (state === 'ended') {
    return 'This session has ended. The transcript stays here, and the written answer comes next.';
  }
  return undefined;
}

/** What an empty transcript says, which differs by window state rather than being generic. */
export function emptyTranscriptMessage(window: SessionWindow, timeZone: string): string {
  if (window.state === 'not_started') {
    const startsAt = new Date(window.startsAt);
    return `Your text session starts ${dateFormat(timeZone).format(startsAt)} at ${timeFormat(timeZone).format(startsAt)} ${timeZone}.`;
  }
  if (window.state === 'ended') return 'Nothing was written in this session.';
  return 'No messages yet. Write the question you booked this session for.';
}

/**
 * The transcript, plus anything this browser has just had accepted.
 *
 * A poll is up to `SESSION_POLL_MS` away, so a message the server has already stored would
 * otherwise sit invisible for five seconds after the party pressed Send. These are **not**
 * optimistic: each one is a message the route answered `ok` for, with the id it was given, so
 * the de-duplication is exact and the poll that catches up changes nothing on screen.
 */
export function mergeAccepted(
  fromServer: readonly SessionMessageDto[],
  accepted: readonly SessionMessageDto[],
): SessionMessageDto[] {
  const known = new Set(fromServer.map((message) => message.id));
  return [...fromServer, ...accepted.filter((message) => !known.has(message.id))];
}

/**
 * What a refused send says, preferring the field error to the generic one.
 *
 * `apiHandler` answers a validation failure with `fieldErrors.body`, which is the sentence
 * written for this control ("Write a message before sending it."), while `message` is the
 * envelope's summary ("Validation failed") and says nothing useful to a party.
 */
export function sendFailureMessage(error: {
  message: string;
  fieldErrors?: Record<string, string[] | undefined>;
}): string {
  return error.fieldErrors?.body?.[0] ?? error.message;
}

/**
 * The server's messages as the design system's transcript.
 *
 * **`isOwn` comes from `viewerUserId`, never from the name.** Two people called Alex in one
 * session would otherwise both sit on the right, which is why `SessionTranscript` takes
 * ownership as a prop instead of inferring it.
 */
export function transcriptMessages(
  view: SessionViewDto,
  timeZone: string,
  accepted: readonly SessionMessageDto[] = [],
): SessionMessage[] {
  const time = timeFormat(timeZone);
  return mergeAccepted(view.messages, accepted).map((message) => ({
    id: message.id,
    author: message.authorName,
    sentAt: message.createdAt,
    timeLabel: time.format(new Date(message.createdAt)),
    body: message.body,
    delivery: 'sent',
    isOwn: message.authorId === view.viewerUserId,
  }));
}

export interface SessionScreenProps {
  bookingId: string;
  /**
   * Where "back" goes, supplied by the page from the caller's own roles.
   *
   * Not hard-coded: a mentee's sessions are at `/home` and a mentor's at `/mentor/sessions`,
   * and sending a mentor to the mentee home would bounce them off its role guard — a dead end
   * reached from an error screen, which is the worst place to put one.
   */
  backHref: string;
}

/**
 * One confirmed booking's text session, for whichever of its two parties is reading (#26).
 *
 * One component for both roles, because it is the same screen from opposite sides — the
 * server decides who the caller is and names the *other* person, so there is no role here to
 * get wrong and no id to tamper with.
 *
 * **Nothing about time is computed here.** The window state, the start and the end all arrive
 * from the route; a browser's clock is a setting, and it is the same answer that decides
 * whether a message may be posted at all. This screen renders what it was told.
 *
 * **A settled session stops polling.** Until the window ends it polls every `SESSION_POLL_MS`,
 * including before it starts, so the composer opens on its own when the booked minute arrives.
 * After it ends it polls every `SETTLING_POLL_MS` while the written answer is owed, and stops
 * once the answer is posted: a tab left open on a finished session does not keep asking.
 *
 * **A refused send is the server's answer, shown where it was typed.** The window is decided
 * again at the write, so a tab left open across the end boundary is told "this session has
 * ended" rather than silently dropping the message — and the text stays in the box, because a
 * party who is told to try later should not have to retype what they wrote.
 */
export function SessionScreen({ bookingId, backHref }: SessionScreenProps) {
  const timeZone = useViewerTimeZone();
  // The cadence depends on the answer the poll returns, so it is derived state held here and
  // adjusted during render (the supported pattern) rather than set from an effect.
  const [pollMs, setPollMs] = useState(SESSION_POLL_MS);
  const resource = useApiResource<SessionViewDto>(`/api/sessions/${encodeURIComponent(bookingId)}`, {
    pollMs,
    // The answer that stops the polling arrives in the polled response, so it is a predicate
    // the hook evaluates rather than something this component switches off in an effect.
    // Only a loaded, unsettled session is worth re-reading. With no data in hand the first
    // read is already on its way, and a refused one (a third user, a cancelled or unpaid
    // booking) would be refused again every few seconds for as long as the tab stays open.
    pollWhile: (view) => view !== undefined && pollIntervalFor(view) !== null,
  });
  const [posted, setPosted] = useState<SessionAnswerDto | null>(null);
  const wanted = resource.data === undefined ? null : pollIntervalFor(resource.data);
  if (wanted !== null && wanted !== pollMs) setPollMs(wanted);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const [accepted, setAccepted] = useState<SessionMessageDto[]>([]);

  async function send(): Promise<void> {
    setSending(true);
    setFailure(undefined);
    const result = await apiCall<SessionMessageDto>(`/api/sessions/${encodeURIComponent(bookingId)}/messages`, {
      body: { body: draft },
    });
    setSending(false);
    if (!result.ok) {
      setFailure(sendFailureMessage(result.error));
      return;
    }
    setAccepted((current: SessionMessageDto[]) => [...current, result.data]);
    setDraft('');
  }

  if (resource.loading) return <LoadingMessage message="Opening your text session" />;
  if (resource.error !== undefined || resource.data === undefined) {
    return <ErrorMessage
      message={resource.error ?? 'We could not open this text session.'}
      action={<Button asChild intent="neutral" appearance="stroke"><Link href={backHref}>Back to your sessions</Link></Button>}
    />;
  }

  const view = resource.data;
  const reason = closedReason(view.window.state);
  // What this browser has just had accepted wins over the poll, which may be 30 seconds behind.
  const answer = posted ?? view.answer;
  return <div className="dm-product-stack">
    <SessionHeader
      title={`Text session with ${view.counterpartName}`}
      state={headerState(view.window.state)}
      participants={`You and ${view.counterpartName}`}
      schedule={scheduleLabel(view.window, timeZone)}
      notice={SESSION_IS_TEXT_MESSAGE}
    />
    <SessionTranscript
      messages={transcriptMessages(view, timeZone, accepted)}
      emptyMessage={emptyTranscriptMessage(view.window, timeZone)}
      composer={reason === undefined
        ? <SessionComposer
            value={draft}
            maxLength={view.maxMessageLength}
            pending={sending}
            error={failure}
            onChange={(value) => { setDraft(value); setFailure(undefined); }}
            onSend={send}
          />
        // What a party had typed when the window closed under them stays on screen to copy.
        : <SessionComposerClosed reason={reason} unsent={draft} />}
    />
    <AnswerPanel
      bookingId={view.bookingId}
      viewerRole={view.viewerRole}
      mentorName={view.viewerRole === 'mentee' ? view.counterpartName : 'you'}
      windowState={view.window.state}
      answer={answer}
      answerOwed={view.answerOwed && answer === null}
      timeZone={timeZone}
      onPosted={setPosted}
    />
    <NotePanel
      bookingId={view.bookingId}
      viewerRole={view.viewerRole}
      mentorName={view.viewerRole === 'mentee' ? view.counterpartName : 'you'}
      answerPosted={answer !== null}
      timeZone={timeZone}
      pollMs={SETTLING_POLL_MS}
    />
    <DisputePanel bookingId={view.bookingId} windowState={view.window.state} timeZone={timeZone} />
  </div>;
}
