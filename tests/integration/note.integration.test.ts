import { resolve } from 'node:path';
import { describe, expect, inject, it, vi } from 'vitest';
import {
  captureBrowserFailure,
  closeAgentBrowser,
  integrationArtifactsDirectory,
  runAgentBrowser,
  signInAs,
  signInCookieHeader,
} from './agent-browser';
import { expectAbsent } from './assertions';
import { OTHER_MENTOR_LOGIN, resetOtherMentor, seedOtherMentor } from './fixtures/answer';
import { resetPublishedMentorProfile, seedOfferReadyMentor } from './fixtures/mentor';
import { resetTextSessions, seedTextSessions } from './fixtures/session';

const CSRF_HEADERS = {
  'content-type': 'application/json',
  'x-devmentor-request': '1',
};

const ANSWER = 'Validate once at the HTTP boundary, then hand the service a typed command.';
const NOTE = 'Next session: walk through how the typed command fails, and retry the import.';
const DRAFT_ONLY = 'Private draft the mentee must never see before it is sent.';

interface NoteVersion {
  version: number;
  body: string;
  status: string;
  sentAt: string | null;
}

interface NoteView {
  current: NoteVersion | null;
  history: NoteVersion[];
  canDraft: boolean;
  viewerRole: 'mentee' | 'mentor';
}

function noteRequest(
  baseUrl: string,
  cookie: string,
  id: string,
  method: 'GET' | 'PUT' | 'POST',
  options: { suffix?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<Response> {
  return fetch(`${baseUrl}/api/notes/${id}${options.suffix ?? ''}`, {
    method,
    headers: { ...(method === 'GET' ? {} : (options.headers ?? CSRF_HEADERS)), cookie },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

async function readNote(baseUrl: string, cookie: string, id: string): Promise<NoteView> {
  const response = await noteRequest(baseUrl, cookie, id, 'GET');
  expect(response.status).toBe(200);
  return ((await response.json()) as { data: NoteView }).data;
}

async function postAnswer(baseUrl: string, cookie: string, id: string): Promise<void> {
  const response = await fetch(`${baseUrl}/api/sessions/${id}/answer`, {
    method: 'PUT',
    headers: { ...CSRF_HEADERS, cookie },
    body: JSON.stringify({ body: ANSWER }),
  });
  expect(response.status).toBe(200);
}

async function unreadKinds(baseUrl: string, cookie: string): Promise<string[]> {
  const response = await fetch(`${baseUrl}/api/notifications`, { headers: { cookie } });
  const payload = (await response.json()) as { data: { kind: string }[] };
  return payload.data.map((notification) => notification.kind);
}

describe('TC-NOTE-001 the mentor drafts and sends a note, and nobody else can read it', () => {
  it('orders the answer first, hides the draft, sends it and refuses every non-party', async () => {
    const baseUrl = inject('integrationBaseUrl');
    const databaseUrl = inject('integrationDatabaseUrl');

    try {
      // The bookable page first: seeding it clears the mentor's bookings, so the sessions are
      // planted after it.
      const published = await seedOfferReadyMentor(databaseUrl);
      const fixture = await seedTextSessions(databaseUrl);
      const id = fixture.endedBookingId;
      const menteeCookie = await signInCookieHeader(baseUrl, 'mock-mentee');
      const mentorCookie = await signInCookieHeader(baseUrl, 'mock-mentor');
      const operatorCookie = await signInCookieHeader(baseUrl, 'mock-operator');
      const otherMentorCookie = await seedOtherMentor(baseUrl, databaseUrl);

      // D05 orders the answer first: a draft with no answer is refused and stores nothing.
      const early = await noteRequest(baseUrl, mentorCookie, id, 'PUT', { body: { body: NOTE } });
      expect(early.status).toBe(409);
      expect(await early.text()).toContain('The written answer comes first.');
      expect(await readNote(baseUrl, mentorCookie, id)).toMatchObject({ current: null, canDraft: false });

      await postAnswer(baseUrl, mentorCookie, id);
      expect(await readNote(baseUrl, mentorCookie, id)).toMatchObject({ current: null, canDraft: true });

      // The mentor writes a draft; the mentee sees nothing, and the text is nowhere in their reply.
      const drafted = await noteRequest(baseUrl, mentorCookie, id, 'PUT', { body: { body: DRAFT_ONLY } });
      expect(drafted.status).toBe(200);
      const hidden = await noteRequest(baseUrl, menteeCookie, id, 'GET');
      expect(hidden.status).toBe(200);
      const hiddenText = await hidden.text();
      expect(hiddenText).not.toContain(DRAFT_ONLY);
      expect(JSON.parse(hiddenText).data).toMatchObject({ current: null, history: [], viewerRole: 'mentee' });
      expect(await unreadKinds(baseUrl, menteeCookie)).not.toContain('note_awaiting_approval');

      // Rewriting the draft keeps one version, and the empty body is refused on its field.
      const rewritten = await noteRequest(baseUrl, mentorCookie, id, 'PUT', { body: { body: NOTE } });
      expect(rewritten.status).toBe(200);
      expect(await readNote(baseUrl, mentorCookie, id)).toMatchObject({
        current: { version: 1, body: NOTE, status: 'draft' },
        history: [{ version: 1 }],
      });
      const empty = await noteRequest(baseUrl, mentorCookie, id, 'PUT', { body: { body: '  ' } });
      expect(empty.status).toBe(422);
      expect(await empty.text()).toContain('Write the note before saving it.');
      // A mutation without the CSRF header never reaches the route.
      expect((await noteRequest(baseUrl, mentorCookie, id, 'PUT', {
        body: { body: NOTE },
        headers: { 'content-type': 'application/json' },
      })).status).toBe(403);

      // Only the booking's own mentor writes or sends. The mentee is refused with the mentor-only
      // wording; a second mentor and an operator are refused as strangers, on every verb.
      expect((await noteRequest(baseUrl, menteeCookie, id, 'PUT', { body: { body: 'x' } })).status).toBe(403);
      expect((await noteRequest(baseUrl, menteeCookie, id, 'POST', { suffix: '/send' })).status).toBe(403);
      for (const cookie of [otherMentorCookie, operatorCookie]) {
        for (const refused of [
          await noteRequest(baseUrl, cookie, id, 'GET'),
          await noteRequest(baseUrl, cookie, id, 'PUT', { body: { body: 'x' } }),
          await noteRequest(baseUrl, cookie, id, 'POST', { suffix: '/send' }),
        ]) {
          expect(refused.status).toBe(403);
          const text = await refused.text();
          expect(text).toContain('belongs to the mentee and the mentor');
          expect(text).not.toContain(NOTE);
        }
      }
      // An unconfirmed booking has no note to read.
      expect((await noteRequest(baseUrl, mentorCookie, fixture.unpaidBookingId, 'GET')).status).toBe(404);
      // There is no list route at all.
      expect((await fetch(`${baseUrl}/api/notes`, { headers: { cookie: mentorCookie } })).status).toBe(404);

      // Sending: the mentee now sees it, awaiting their approval, and is told it is there.
      const sent = await noteRequest(baseUrl, mentorCookie, id, 'POST', { suffix: '/send' });
      expect(sent.status).toBe(200);
      expect(((await sent.json()) as { data: NoteVersion }).data).toMatchObject({
        status: 'awaiting_approval',
      });
      expect(await readNote(baseUrl, menteeCookie, id)).toMatchObject({
        current: { version: 1, body: NOTE, status: 'awaiting_approval' },
        canDraft: false,
        viewerRole: 'mentee',
      });
      expect(await unreadKinds(baseUrl, menteeCookie)).toContain('note_awaiting_approval');
      const notifications = await (await fetch(`${baseUrl}/api/notifications`, {
        headers: { cookie: menteeCookie },
      })).text();
      expect(notifications).not.toContain(NOTE);

      // Sent is read-only for both until the mentee decides, and cannot be sent twice.
      expect((await noteRequest(baseUrl, mentorCookie, id, 'PUT', { body: { body: 'late edit' } })).status)
        .toBe(409);
      expect((await noteRequest(baseUrl, mentorCookie, id, 'POST', { suffix: '/send' })).status).toBe(409);
      expect(await readNote(baseUrl, mentorCookie, id)).toMatchObject({
        current: { body: NOTE, status: 'awaiting_approval' },
        canDraft: false,
      });

      // The note is behind the party check and appears in no public payload.
      for (const path of ['/api/mentors', `/api/mentors/${published.slug}`]) {
        const response = await fetch(`${baseUrl}${path}`);
        expect(response.status).toBe(200);
        const text = await response.text();
        expect(text).toContain(published.slug);
        for (const leak of [NOTE, DRAFT_ONLY, 'session_notes', 'declineComment']) {
          expect(text).not.toContain(leak);
        }
      }
    } finally {
      await resetTextSessions(databaseUrl);
      await resetOtherMentor(databaseUrl);
      await resetPublishedMentorProfile(databaseUrl);
    }
  });
});

describe('TC-NOTE-002 the session screen drafts, sends and shows the note without an edit control for the mentee', () => {
  it('walks the mentor through the draft and the mentee and a third user through the sent note', async () => {
    const baseUrl = inject('integrationBaseUrl');
    const databaseUrl = inject('integrationDatabaseUrl');
    const session = `devmentor-session-note-${process.pid}`;

    try {
      const fixture = await seedTextSessions(databaseUrl);
      await seedOtherMentor(baseUrl, databaseUrl);
      const id = fixture.endedBookingId;
      const screen = `${baseUrl}/sessions/${id}`;
      const mentorCookie = await signInCookieHeader(baseUrl, 'mock-mentor');
      await postAnswer(baseUrl, mentorCookie, id);

      // The mentor: the editor is there, and the note goes from draft to sent from the screen.
      await signInAs(session, baseUrl, 'mock-mentor');
      await runAgentBrowser(session, 'open', screen);
      const editor = await runAgentBrowser(session, 'snapshot');
      expect(editor).toMatch(/textbox "Private session note/);
      expect(editor).not.toMatch(/button "Send for approval"/);
      await runAgentBrowser(session, 'find', 'label', 'Private session note', 'fill', NOTE);
      await runAgentBrowser(session, 'find', 'role', 'button', 'click', '--name', 'Save draft');
      await runAgentBrowser(session, 'wait', '--text', 'Send for approval');
      await runAgentBrowser(
        session,
        'screenshot',
        resolve(integrationArtifactsDirectory, 'session-note-draft-mentor.png'),
        '--full',
      );
      await runAgentBrowser(session, 'find', 'role', 'button', 'click', '--name', 'Send for approval');
      // The chip is capitalised by CSS, so the rendered text is not the DOM text: wait on the
      // note's own caption, which only the sent view carries beside no editor.
      await runAgentBrowser(session, 'wait', '--text', 'Sent ');
      const sent = await runAgentBrowser(session, 'snapshot');
      expect(sent).toContain(NOTE);
      expectAbsent(
        sent,
        { role: 'button', text: /Send for approval/ },
        { tree: 'the mentor\'s sent note', provenBy: [{ role: 'button', text: 'Sign out' }] },
      );

      // The mentee: the note is awaiting their approval and there is no textbox for its body.
      await signInAs(session, baseUrl, 'mock-mentee');
      await runAgentBrowser(session, 'open', screen);
      await runAgentBrowser(session, 'wait', '--text', 'This note is private');
      const read = await runAgentBrowser(session, 'snapshot');
      expect(read).toContain(NOTE);
      expect(read).toContain('This note is private');
      expectAbsent(
        read,
        { role: 'textbox' },
        { tree: 'the mentee\'s sent note', provenBy: [{ role: 'button', text: 'Sign out' }] },
      );
      await runAgentBrowser(
        session,
        'screenshot',
        resolve(integrationArtifactsDirectory, 'session-note-sent-mentee.png'),
        '--full',
      );

      // A third user is refused on the screen, with no sign of the note.
      await signInAs(session, baseUrl, OTHER_MENTOR_LOGIN);
      await runAgentBrowser(session, 'open', screen);
      const refused = await runAgentBrowser(session, 'snapshot');
      expect(refused).toContain('belongs to the mentee and the mentor');
      expect(refused).not.toContain(NOTE);
    } catch (error) {
      await captureBrowserFailure(session, 'session-note');
      throw error;
    } finally {
      try {
        await closeAgentBrowser(session);
      } finally {
        await resetTextSessions(databaseUrl);
        await resetOtherMentor(databaseUrl);
      }
    }
  });
});
