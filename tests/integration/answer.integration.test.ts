import { resolve } from 'node:path';
import { describe, expect, inject, it } from 'vitest';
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
const REPLACEMENT = 'Validate once at the boundary and keep the failure case a separate type.';

interface SessionView {
  answer: { body: string; postedAt: string } | null;
  answerOwed: boolean;
  viewerRole: 'mentee' | 'mentor';
}

async function readSession(baseUrl: string, cookie: string, id: string): Promise<SessionView> {
  const response = await fetch(`${baseUrl}/api/sessions/${id}`, { headers: { cookie } });
  expect(response.status).toBe(200);
  return ((await response.json()) as { data: SessionView }).data;
}

function putAnswer(
  baseUrl: string,
  cookie: string,
  id: string,
  body: unknown,
  headers: Record<string, string> = CSRF_HEADERS,
): Promise<Response> {
  return fetch(`${baseUrl}/api/sessions/${id}/answer`, {
    method: 'PUT',
    headers: { ...headers, cookie },
    body: JSON.stringify(body),
  });
}

async function unreadKinds(baseUrl: string, cookie: string): Promise<string[]> {
  const response = await fetch(`${baseUrl}/api/notifications`, { headers: { cookie } });
  const payload = (await response.json()) as { data: { kind: string; bookingId: string | null }[] };
  return payload.data.map((notification) => notification.kind);
}

describe('TC-ANSWER-001 only the booking\'s mentor posts the answer, and both parties keep it', () => {
  it('posts, replaces and reads the answer, refuses everyone else and leaks it to no public payload', async () => {
    const baseUrl = inject('integrationBaseUrl');
    const databaseUrl = inject('integrationDatabaseUrl');

    try {
      // The bookable page first: seeding it clears the mentor's bookings, so the sessions are
      // planted after it.
      const published = await seedOfferReadyMentor(databaseUrl);
      const fixture = await seedTextSessions(databaseUrl);
      const menteeCookie = await signInCookieHeader(baseUrl, 'mock-mentee');
      const mentorCookie = await signInCookieHeader(baseUrl, 'mock-mentor');
      const operatorCookie = await signInCookieHeader(baseUrl, 'mock-operator');
      const otherMentorCookie = await seedOtherMentor(baseUrl, databaseUrl);

      // Before anything is posted the window has ended and the answer is owed.
      const owed = await readSession(baseUrl, menteeCookie, fixture.endedBookingId);
      expect(owed).toMatchObject({ answer: null, answerOwed: true, viewerRole: 'mentee' });
      expect(await unreadKinds(baseUrl, menteeCookie)).not.toContain('answer_posted');

      // Nobody but this booking's mentor may post: not the mentee, not a mentor of another
      // session, not an operator. Each is refused and nothing is stored.
      for (const cookie of [menteeCookie, otherMentorCookie, operatorCookie]) {
        const refused = await putAnswer(baseUrl, cookie, fixture.endedBookingId, { body: ANSWER });
        expect(refused.status).toBe(403);
        expect(await refused.text()).not.toContain(ANSWER);
      }
      expect(await readSession(baseUrl, menteeCookie, fixture.endedBookingId))
        .toMatchObject({ answer: null, answerOwed: true });
      // The other mentor cannot even read the session the answer belongs to.
      const otherRead = await fetch(`${baseUrl}/api/sessions/${fixture.endedBookingId}`, {
        headers: { cookie: otherMentorCookie },
      });
      expect(otherRead.status).toBe(403);

      // A booking that was never confirmed has no session to answer.
      expect((await putAnswer(baseUrl, mentorCookie, fixture.unpaidBookingId, { body: ANSWER })).status)
        .toBe(404);
      // A mutation without the CSRF header is refused before the route runs, and an empty body
      // is refused on its field.
      expect((await putAnswer(baseUrl, mentorCookie, fixture.endedBookingId, { body: ANSWER }, {
        'content-type': 'application/json',
      })).status).toBe(403);
      const empty = await putAnswer(baseUrl, mentorCookie, fixture.endedBookingId, { body: '   ' });
      expect(empty.status).toBe(422);
      expect(await empty.text()).toContain('Write the answer before posting it.');

      // The booking's own mentor posts it.
      const posted = await putAnswer(baseUrl, mentorCookie, fixture.endedBookingId, { body: ANSWER });
      expect(posted.status).toBe(200);
      const { postedAt } = ((await posted.json()) as { data: { body: string; postedAt: string } }).data;

      // The mentee reads it and was told it arrived, without the notification carrying it.
      const asMentee = await readSession(baseUrl, menteeCookie, fixture.endedBookingId);
      expect(asMentee).toMatchObject({
        answer: { body: ANSWER, postedAt },
        answerOwed: false,
        viewerRole: 'mentee',
      });
      expect(await unreadKinds(baseUrl, menteeCookie)).toContain('answer_posted');
      const notifications = await (await fetch(`${baseUrl}/api/notifications`, {
        headers: { cookie: menteeCookie },
      })).text();
      expect(notifications).not.toContain(ANSWER);
      // The mentor holds the same answer, as the mentor.
      expect(await readSession(baseUrl, mentorCookie, fixture.endedBookingId))
        .toMatchObject({ answer: { body: ANSWER }, viewerRole: 'mentor' });

      // Replacing it keeps the first posting's instant and tells the mentee nothing new.
      expect((await putAnswer(baseUrl, mentorCookie, fixture.endedBookingId, { body: REPLACEMENT })).status)
        .toBe(200);
      const replaced = await readSession(baseUrl, menteeCookie, fixture.endedBookingId);
      expect(replaced.answer).toEqual({ body: REPLACEMENT, postedAt });
      expect((await unreadKinds(baseUrl, menteeCookie)).filter((kind) => kind === 'answer_posted'))
        .toHaveLength(1);

      // The answer is behind the party check and appears in no public payload.
      for (const path of ['/api/mentors', `/api/mentors/${published.slug}`]) {
        const response = await fetch(`${baseUrl}${path}`);
        expect(response.status).toBe(200);
        const text = await response.text();
        expect(text).toContain(published.slug);
        for (const leak of [REPLACEMENT, ANSWER, 'writtenAnswer', 'written_answer', '"answer"']) {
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

describe('TC-ANSWER-002 the session screen shows the answer as owed, posts it and keeps it', () => {
  it('walks the mentee, the mentor and a second mentor through the ended session', async () => {
    const baseUrl = inject('integrationBaseUrl');
    const databaseUrl = inject('integrationDatabaseUrl');
    const session = `devmentor-written-answer-${process.pid}`;

    try {
      const fixture = await seedTextSessions(databaseUrl);
      await seedOtherMentor(baseUrl, databaseUrl);
      const screen = `${baseUrl}/sessions/${fixture.endedBookingId}`;

      // The mentee: the answer is awaited, no date is promised and there is nothing to type.
      await signInAs(session, baseUrl, 'mock-mentee');
      await runAgentBrowser(session, 'open', screen);
      const owed = await runAgentBrowser(session, 'snapshot');
      expect(owed).toMatch(/Awaiting answer/i);
      expect(owed).toContain('DevMentor does not promise a time');
      expect(owed).not.toMatch(/Posted/);
      expectAbsent(
        owed,
        { role: 'textbox' },
        { tree: 'the mentee\'s owed answer', provenBy: [{ role: 'button', text: 'Sign out' }] },
      );
      await runAgentBrowser(
        session,
        'screenshot',
        resolve(integrationArtifactsDirectory, 'written-answer-owed-mentee.png'),
        '--full',
      );

      // The mentor: told it is owed, writes it and sees it posted.
      await signInAs(session, baseUrl, 'mock-mentor');
      await runAgentBrowser(session, 'open', screen);
      const editor = await runAgentBrowser(session, 'snapshot');
      expect(editor).toContain('Your written answer is still owed.');
      expect(editor).toMatch(/textbox "Written answer/);
      await runAgentBrowser(session, 'find', 'label', 'Written answer', 'fill', ANSWER);
      await runAgentBrowser(session, 'find', 'role', 'button', 'click', '--name', 'Post answer');
      await runAgentBrowser(session, 'wait', '--text', 'Replace the answer');
      const afterPost = await runAgentBrowser(session, 'snapshot');
      expect(afterPost).toContain(ANSWER);
      expect(afterPost).toContain('Posted');
      await runAgentBrowser(
        session,
        'screenshot',
        resolve(integrationArtifactsDirectory, 'written-answer-posted-mentor.png'),
        '--full',
      );

      // The mentee, opening the session afresh, reads it and still has no editor.
      await signInAs(session, baseUrl, 'mock-mentee');
      await runAgentBrowser(session, 'open', screen);
      const read = await runAgentBrowser(session, 'snapshot');
      expect(read).toContain(ANSWER);
      expect(read).toContain('Posted');
      expect(read).not.toMatch(/Awaiting answer/i);
      expectAbsent(
        read,
        { role: 'textbox' },
        { tree: 'the mentee\'s posted answer', provenBy: [{ role: 'button', text: 'Sign out' }] },
      );
      expectAbsent(
        read,
        { role: 'button', text: /Replace/ },
        { tree: 'the mentee\'s posted answer', provenBy: [{ role: 'button', text: 'Sign out' }] },
      );
      await runAgentBrowser(
        session,
        'screenshot',
        resolve(integrationArtifactsDirectory, 'written-answer-posted-mentee.png'),
        '--full',
      );

      // A second mentor is refused on the screen as well as in JSON.
      await signInAs(session, baseUrl, OTHER_MENTOR_LOGIN);
      await runAgentBrowser(session, 'open', screen);
      // The screen renders "Opening your text session" before the refusal arrives.
      await runAgentBrowser(session, 'wait', '--text', 'belongs to the mentee and the mentor');
      const refused = await runAgentBrowser(session, 'snapshot');
      expect(refused).toContain('belongs to the mentee and the mentor');
      expect(refused).not.toContain(ANSWER);
    } catch (error) {
      await captureBrowserFailure(session, 'written-answer');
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
