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
const FIRST_NOTE = 'Session recap: validation belongs at the boundary. Follow-up still to be named.';
const SECOND_NOTE = 'Session recap: validate at the boundary, then retry the import with a typed result.';
const THIRD_NOTE = 'Session recap, third version: typed command, retry the import, and name the failure cases.';
const FIRST_COMMENT = 'The follow-up is missing, so I cannot tell what we agreed.';
const SECOND_COMMENT = 'Still no follow-up. Name the retry we agreed on.';

interface NoteVersion {
  id: string;
  version: number;
  body: string;
  status: string;
  declineComment: string | null;
  decidedAt: string | null;
}

interface NoteView {
  current: NoteVersion | null;
  history: NoteVersion[];
  declineCount: number;
  canDraft: boolean;
  viewerRole: 'mentee' | 'mentor';
}

function call(
  baseUrl: string,
  cookie: string,
  path: string,
  method: 'GET' | 'PUT' | 'POST',
  body?: unknown,
): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: { ...(method === 'GET' ? {} : CSRF_HEADERS), cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function readNote(baseUrl: string, cookie: string, id: string): Promise<NoteView> {
  const response = await call(baseUrl, cookie, `/api/notes/${id}`, 'GET');
  expect(response.status).toBe(200);
  return ((await response.json()) as { data: NoteView }).data;
}

async function draftAndSend(baseUrl: string, cookie: string, id: string, body: string): Promise<void> {
  expect((await call(baseUrl, cookie, `/api/notes/${id}`, 'PUT', { body })).status).toBe(200);
  expect((await call(baseUrl, cookie, `/api/notes/${id}/send`, 'POST')).status).toBe(200);
}

async function postAnswer(baseUrl: string, cookie: string, id: string): Promise<Response> {
  return call(baseUrl, cookie, `/api/sessions/${id}/answer`, 'PUT', { body: ANSWER });
}

async function unreadKinds(baseUrl: string, cookie: string): Promise<string[]> {
  const response = await fetch(`${baseUrl}/api/notifications`, { headers: { cookie } });
  const payload = (await response.json()) as { data: { kind: string }[] };
  return payload.data.map((notification) => notification.kind);
}

/**
 * Poll the accessibility snapshot for a pattern. `agent-browser wait --text` matches the
 * rendered text, so a status chip capitalised by CSS never matches the DOM string.
 */
async function snapshotMatching(session: string, pattern: RegExp): Promise<string> {
  let latest = '';
  await vi.waitFor(async () => {
    latest = await runAgentBrowser(session, 'snapshot');
    expect(latest).toMatch(pattern);
  }, { timeout: 30_000, interval: 500 });
  return latest;
}

describe('TC-NOTE-003 the mentee decides, the mentor redrafts, and only the operator count is public', () => {
  it('declines twice, approves the third version and keeps every word of it behind the party check', async () => {
    const baseUrl = inject('integrationBaseUrl');
    const databaseUrl = inject('integrationDatabaseUrl');

    try {
      const published = await seedOfferReadyMentor(databaseUrl);
      const fixture = await seedTextSessions(databaseUrl);
      const id = fixture.endedBookingId;
      const menteeCookie = await signInCookieHeader(baseUrl, 'mock-mentee');
      const mentorCookie = await signInCookieHeader(baseUrl, 'mock-mentor');
      const operatorCookie = await signInCookieHeader(baseUrl, 'mock-operator');
      const otherMentorCookie = await seedOtherMentor(baseUrl, databaseUrl);

      expect((await postAnswer(baseUrl, mentorCookie, id)).status).toBe(200);
      await draftAndSend(baseUrl, mentorCookie, id, FIRST_NOTE);

      // Only the mentee decides. The mentor is refused with the mentee-only wording, a second
      // mentor and the operator as strangers, and nothing changed.
      expect((await call(baseUrl, mentorCookie, `/api/notes/${id}/approve`, 'POST')).status).toBe(403);
      expect((await call(baseUrl, mentorCookie, `/api/notes/${id}/decline`, 'POST', {
        comment: 'x',
      })).status).toBe(403);
      for (const cookie of [otherMentorCookie, operatorCookie]) {
        expect((await call(baseUrl, cookie, `/api/notes/${id}/approve`, 'POST')).status).toBe(403);
        expect((await call(baseUrl, cookie, `/api/notes/${id}/decline`, 'POST', {
          comment: 'x',
        })).status).toBe(403);
      }
      expect((await readNote(baseUrl, menteeCookie, id)).current?.status).toBe('awaiting_approval');

      // A decline with no comment is refused on the comment field, and nothing is stored.
      for (const comment of ['', '   ']) {
        const refused = await call(baseUrl, menteeCookie, `/api/notes/${id}/decline`, 'POST', { comment });
        expect(refused.status).toBe(422);
        const payload = (await refused.json()) as { error: { fieldErrors?: Record<string, string[]> } };
        expect(payload.error.fieldErrors?.comment?.[0]).toContain('Say what you would like changed');
      }
      // A mutation without the CSRF header never reaches the route.
      expect((await fetch(`${baseUrl}/api/notes/${id}/approve`, {
        method: 'POST',
        headers: { cookie: menteeCookie },
      })).status).toBe(403);
      expect((await readNote(baseUrl, menteeCookie, id)).current?.status).toBe('awaiting_approval');

      // First decline: the comment is attached to the refused version, the mentor is told, and
      // the declined version never reads as approved.
      const declined = await call(baseUrl, menteeCookie, `/api/notes/${id}/decline`, 'POST', {
        comment: FIRST_COMMENT,
      });
      expect(declined.status).toBe(200);
      expect(((await declined.json()) as { data: NoteVersion }).data).toMatchObject({
        version: 1,
        status: 'declined',
        declineComment: FIRST_COMMENT,
      });
      expect(await unreadKinds(baseUrl, mentorCookie)).toContain('note_declined');
      const mentorNotifications = await (await fetch(`${baseUrl}/api/notifications`, {
        headers: { cookie: mentorCookie },
      })).text();
      for (const text of [FIRST_COMMENT, FIRST_NOTE]) expect(mentorNotifications).not.toContain(text);
      expect(await readNote(baseUrl, mentorCookie, id)).toMatchObject({
        current: { version: 1, status: 'declined', declineComment: FIRST_COMMENT },
        declineCount: 1,
        canDraft: true,
      });
      // A decided version can be neither approved nor declined again.
      expect((await call(baseUrl, menteeCookie, `/api/notes/${id}/approve`, 'POST')).status).toBe(409);

      // Redraft: a new version, the refused one untouched and still carrying its comment.
      await draftAndSend(baseUrl, mentorCookie, id, SECOND_NOTE);
      const second = await readNote(baseUrl, menteeCookie, id);
      expect(second).toMatchObject({ current: { version: 2, status: 'awaiting_approval' }, declineCount: 1 });
      expect(second.history.map((version) => [version.version, version.status])).toEqual([
        [2, 'awaiting_approval'],
        [1, 'declined'],
      ]);
      expect(second.history[1]).toMatchObject({ body: FIRST_NOTE, declineComment: FIRST_COMMENT });

      // Second decline, then the count: two refused versions.
      expect((await call(baseUrl, menteeCookie, `/api/notes/${id}/decline`, 'POST', {
        comment: SECOND_COMMENT,
      })).status).toBe(200);
      expect((await readNote(baseUrl, mentorCookie, id)).declineCount).toBe(2);

      // The operator reads the count and no note text: the page says 2, and neither version nor
      // either comment is anywhere in it.
      const adminPage = await fetch(`${baseUrl}/admin/session-notes`, { headers: { cookie: operatorCookie } });
      expect(adminPage.status).toBe(200);
      const adminHtml = await adminPage.text();
      expect(adminHtml).toContain('2 times');
      for (const secret of [FIRST_NOTE, SECOND_NOTE, FIRST_COMMENT, SECOND_COMMENT, ANSWER]) {
        expect(adminHtml).not.toContain(secret);
      }
      // The page is the operator's alone: a mentee is sent away rather than shown the counts.
      const menteeAdmin = await fetch(`${baseUrl}/admin/session-notes`, {
        headers: { cookie: menteeCookie },
        redirect: 'manual',
      });
      expect(menteeAdmin.status).toBeGreaterThanOrEqual(300);
      expect(menteeAdmin.status).toBeLessThan(400);
      expect(await menteeAdmin.text()).not.toContain('2 times');

      // Third version, approved.
      await draftAndSend(baseUrl, mentorCookie, id, THIRD_NOTE);
      const approved = await call(baseUrl, menteeCookie, `/api/notes/${id}/approve`, 'POST');
      expect(approved.status).toBe(200);
      expect(((await approved.json()) as { data: NoteVersion }).data).toMatchObject({
        version: 3,
        status: 'approved',
      });
      expect(await unreadKinds(baseUrl, mentorCookie)).toContain('note_approved');
      const approvedView = await readNote(baseUrl, mentorCookie, id);
      expect(approvedView).toMatchObject({
        current: { version: 3, status: 'approved' },
        declineCount: 2,
        canDraft: false,
      });
      expect(await readNote(baseUrl, menteeCookie, id)).toMatchObject({
        current: { version: 3, status: 'approved', body: THIRD_NOTE },
        canDraft: false,
      });

      // Approval is terminal and freezes the answer it was given against.
      expect((await call(baseUrl, menteeCookie, `/api/notes/${id}/approve`, 'POST')).status).toBe(409);
      expect((await call(baseUrl, menteeCookie, `/api/notes/${id}/decline`, 'POST', {
        comment: 'Changed my mind.',
      })).status).toBe(409);
      expect((await call(baseUrl, mentorCookie, `/api/notes/${id}`, 'PUT', { body: 'rewrite' })).status).toBe(409);
      const frozen = await postAnswer(baseUrl, mentorCookie, id);
      expect(frozen.status).toBe(409);
      expect(await frozen.text()).toContain('can no longer be changed');

      // An approved note appears in no list route, no public payload and no non-party's reply.
      expect((await fetch(`${baseUrl}/api/notes`, { headers: { cookie: mentorCookie } })).status).toBe(404);
      for (const cookie of [otherMentorCookie, operatorCookie]) {
        const refused = await call(baseUrl, cookie, `/api/notes/${id}`, 'GET');
        expect(refused.status).toBe(403);
        const text = await refused.text();
        for (const secret of [THIRD_NOTE, FIRST_COMMENT]) expect(text).not.toContain(secret);
      }
      for (const path of ['/api/mentors', `/api/mentors/${published.slug}`]) {
        const response = await fetch(`${baseUrl}${path}`);
        expect(response.status).toBe(200);
        const text = await response.text();
        expect(text).toContain(published.slug);
        for (const leak of [THIRD_NOTE, SECOND_NOTE, FIRST_NOTE, FIRST_COMMENT, 'session_notes', 'declineComment']) {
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

describe('TC-NOTE-004 the session screen: decline needs a comment, redraft, then a confirmed approval', () => {
  it('walks the mentee and the mentor through a decline, a redraft and an approval, and the operator reads the count', async () => {
    const baseUrl = inject('integrationBaseUrl');
    const databaseUrl = inject('integrationDatabaseUrl');
    const session = `devmentor-note-decision-${process.pid}`;

    try {
      const fixture = await seedTextSessions(databaseUrl);
      await seedOtherMentor(baseUrl, databaseUrl);
      const id = fixture.endedBookingId;
      const screen = `${baseUrl}/sessions/${id}`;
      const mentorCookie = await signInCookieHeader(baseUrl, 'mock-mentor');
      expect((await postAnswer(baseUrl, mentorCookie, id)).status).toBe(200);
      await draftAndSend(baseUrl, mentorCookie, id, FIRST_NOTE);

      // The mentee: the choice is Approve or Decline, there is no textbox for the note itself.
      await signInAs(session, baseUrl, 'mock-mentee');
      await runAgentBrowser(session, 'open', screen);
      const awaiting = await snapshotMatching(session, /button "Approve note"/);
      expect(awaiting).toContain(FIRST_NOTE);
      expect(awaiting).toMatch(/button "Decline with a comment"/);
      expectAbsent(
        awaiting,
        { role: 'textbox' },
        { tree: "the mentee's awaiting note", provenBy: [{ role: 'button', text: 'Sign out' }] },
      );
      await runAgentBrowser(
        session,
        'screenshot',
        resolve(integrationArtifactsDirectory, 'session-note-decision-mentee.png'),
        '--full',
      );

      // Declining with no comment is refused on the comment field, and the note is unchanged.
      await runAgentBrowser(session, 'find', 'role', 'button', 'click', '--name', 'Decline with a comment');
      await runAgentBrowser(session, 'find', 'role', 'button', 'click', '--name', 'Decline note');
      const refused = await snapshotMatching(session, /Say what you would like changed/);
      expect(refused).toMatch(/textbox "What should change/);
      await runAgentBrowser(
        session,
        'screenshot',
        resolve(integrationArtifactsDirectory, 'session-note-decline-comment-required.png'),
        '--full',
      );

      // With a comment it goes through: the refused version reads as changes requested, never approved.
      await runAgentBrowser(session, 'find', 'label', 'What should change?', 'fill', FIRST_COMMENT);
      await runAgentBrowser(session, 'find', 'role', 'button', 'click', '--name', 'Decline note');
      const declined = await snapshotMatching(session, /Requested changes/);
      expect(declined).toContain(FIRST_COMMENT);
      expect(declined).not.toMatch(/button "Approve note"/);
      expectAbsent(
        declined,
        { role: 'textbox' },
        { tree: "the mentee's declined note", provenBy: [{ role: 'button', text: 'Sign out' }] },
      );
      await runAgentBrowser(
        session,
        'screenshot',
        resolve(integrationArtifactsDirectory, 'session-note-declined-mentee.png'),
        '--full',
      );

      // The mentor sees the comment and redrafts as the next version, from the screen.
      await signInAs(session, baseUrl, 'mock-mentor');
      await runAgentBrowser(session, 'open', screen);
      const redraft = await snapshotMatching(session, /textbox "Redraft as version 2"/);
      expect(redraft).toContain(FIRST_COMMENT);
      await runAgentBrowser(session, 'find', 'label', 'Redraft as version 2', 'fill', SECOND_NOTE);
      await runAgentBrowser(session, 'find', 'role', 'button', 'click', '--name', 'Save redraft');
      await snapshotMatching(session, /button "Send for approval"/);
      await runAgentBrowser(
        session,
        'screenshot',
        resolve(integrationArtifactsDirectory, 'session-note-redraft-mentor.png'),
        '--full',
      );
      await runAgentBrowser(session, 'find', 'role', 'button', 'click', '--name', 'Send for approval');
      await snapshotMatching(session, /Version history/);

      // The mentee approves: the button asks first and says what it does, then the note is
      // approved, private, and offers no decision.
      await signInAs(session, baseUrl, 'mock-mentee');
      await runAgentBrowser(session, 'open', screen);
      await snapshotMatching(session, /button "Approve note"/);
      await runAgentBrowser(session, 'find', 'role', 'button', 'click', '--name', 'Approve note');
      const confirming = await snapshotMatching(session, /Approving is final/);
      expect(confirming).toMatch(/button "Cancel"/);
      await runAgentBrowser(
        session,
        'screenshot',
        resolve(integrationArtifactsDirectory, 'session-note-approve-confirm.png'),
        '--full',
      );
      await runAgentBrowser(session, 'find', 'role', 'button', 'click', '--name', 'Yes, approve this note');
      await vi.waitFor(async () => {
        const settled = await runAgentBrowser(session, 'snapshot');
        expect(settled).not.toMatch(/button "Yes, approve this note"/);
        expect(settled).toMatch(/approved/i);
        expect(settled).toContain('This note is private');
      }, { timeout: 30_000, interval: 500 });
      const approvedView = await runAgentBrowser(session, 'snapshot');
      expect(approvedView).toContain(SECOND_NOTE);
      expectAbsent(
        approvedView,
        { role: 'button', text: /Approve note|Decline/ },
        { tree: "the mentee's approved note", provenBy: [{ role: 'button', text: 'Sign out' }] },
      );
      await runAgentBrowser(
        session,
        'screenshot',
        resolve(integrationArtifactsDirectory, 'session-note-approved-mentee.png'),
        '--full',
      );

      // The operator reads a count for this session, and nothing of either note or comment.
      await signInAs(session, baseUrl, 'mock-operator');
      await runAgentBrowser(session, 'open', `${baseUrl}/admin/session-notes`);
      const counts = await snapshotMatching(session, /1 time/);
      expect(counts).toMatch(/heading "Session notes"/);
      expect(counts).toMatch(/link "Session notes"/);
      for (const secret of [FIRST_NOTE, SECOND_NOTE, FIRST_COMMENT]) {
        expect(counts).not.toContain(secret);
      }
      await runAgentBrowser(
        session,
        'screenshot',
        resolve(integrationArtifactsDirectory, 'session-note-decline-count-operator.png'),
        '--full',
      );

      // A third user is refused on the screen, with no sign of the note.
      await signInAs(session, baseUrl, OTHER_MENTOR_LOGIN);
      await runAgentBrowser(session, 'open', screen);
      const stranger = await runAgentBrowser(session, 'snapshot');
      expect(stranger).toContain('belongs to the mentee and the mentor');
      expect(stranger).not.toContain(SECOND_NOTE);
    } catch (error) {
      await captureBrowserFailure(session, 'note-decision');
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
