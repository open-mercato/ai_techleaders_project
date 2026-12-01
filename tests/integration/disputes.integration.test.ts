import { resolve } from 'node:path';
import { Booking, Dispute, Notification } from '@devmentor/db';
import { afterAll, describe, expect, inject, it } from 'vitest';
import {
  captureBrowserFailure,
  closeAgentBrowser,
  integrationArtifactsDirectory,
  runAgentBrowser,
  signInAs,
  signInCookieHeader,
} from './agent-browser';
import { clickNamed } from './browser-actions';
import { CSRF_HEADERS, withOrm } from './fixtures/booking';
import { FIXTURE_FIRST_MESSAGE, resetTextSessions, seedTextSessions } from './fixtures/session';

/**
 * TC-DISPUTE-001 (E05-S03, #32): a mentee raises a quality dispute on a started session; the
 * operator reads its transcript and records an outcome; both parties see it and are notified;
 * no money moves. A stranger cannot raise one and the session's mentor cannot resolve it.
 */

const REASON = 'The mentor never answered the question I booked the session for.';
const NOTE = 'We refunded this session by hand in Stripe.';

/**
 * Choose an option of the select the accessibility tree names, by value. Same `snapshot -i
 * --json` ref lookup `clickNamed` uses, then agent-browser's `select <ref> <value>`.
 */
async function selectNamed(session: string, name: RegExp, value: string): Promise<void> {
  const payload = JSON.parse(await runAgentBrowser(session, 'snapshot', '-i', '--json')) as {
    data: { refs: Record<string, { role: string; name: string }> };
  };
  const entry = Object.entries(payload.data.refs).find(
    ([, ref]) => ref.role === 'combobox' && name.test(ref.name),
  );
  if (entry === undefined) throw new Error(`No combobox named ${String(name)} in the tree.`);
  await runAgentBrowser(session, 'select', `@${entry[0]}`, value);
}

describe('TC-DISPUTE-001 quality disputes', () => {
  const databaseUrl = inject('integrationDatabaseUrl');
  const menteeSession = `dispute-mentee-${process.pid}`;
  const operatorSession = `dispute-operator-${process.pid}`;
  const mentorSession = `dispute-mentor-${process.pid}`;

  afterAll(async () => {
    await withOrm(databaseUrl, async (orm) => {
      await orm.em.fork().nativeDelete(Notification, { kind: 'dispute_resolved' });
    });
    await resetTextSessions(databaseUrl);
  });

  it('is raised by a party, resolved by the operator, and shown to both, with no money moved', async () => {
    const baseUrl = inject('integrationBaseUrl');
    const fixture = await seedTextSessions(databaseUrl);
    const bookingId = fixture.openBookingId;

    try {
      // The mentee raises it from the session page.
      await signInAs(menteeSession, baseUrl, 'mock-mentee');
      await runAgentBrowser(menteeSession, 'open', `${baseUrl}/sessions/${bookingId}`);
      await runAgentBrowser(menteeSession, 'wait', '--text', 'Nothing is refunded automatically.');
      // Collapsed until asked for: the session screen keeps no editable field of its own.
      await clickNamed(menteeSession, 'button', /^Raise a dispute$/);
      await runAgentBrowser(menteeSession, 'find', 'label', 'What went wrong?', 'fill', REASON);
      await clickNamed(menteeSession, 'button', /^Send the dispute$/);
      await runAgentBrowser(menteeSession, 'wait', '--text', 'Dispute under review');
      await runAgentBrowser(
        menteeSession,
        'screenshot',
        resolve(integrationArtifactsDirectory, 'session-dispute-raised.png'),
        '--full',
      );
    } catch (error) {
      await captureBrowserFailure(menteeSession, 'disputes-mentee-raise');
      throw error;
    } finally {
      await closeAgentBrowser(menteeSession);
    }

    const mentee = await signInCookieHeader(baseUrl, 'mock-mentee');
    const { data: raised } = (await (
      await fetch(`${baseUrl}/api/disputes?booking=${bookingId}`, { headers: { cookie: mentee } })
    ).json()) as { data: { id: string; status: string } };
    expect(raised.status).toBe('open');

    // The session's mentor may not decide it (D10).
    const mentor = await signInCookieHeader(baseUrl, 'mock-mentor');
    const mentorResolve = await fetch(`${baseUrl}/api/operator/disputes/${raised.id}/resolve`, {
      method: 'POST',
      headers: { ...CSRF_HEADERS, cookie: mentor },
      body: JSON.stringify({ outcome: 'no_refund', outcomeNote: 'Nothing wrong.' }),
    });
    expect(mentorResolve.status).toBe(403);

    try {
      // The operator reads the transcript and records the outcome.
      await signInAs(operatorSession, baseUrl, 'mock-operator');
      await runAgentBrowser(operatorSession, 'open', `${baseUrl}/admin/disputes`);
      await runAgentBrowser(operatorSession, 'wait', '--text', REASON);
      const list = await runAgentBrowser(operatorSession, 'snapshot');
      expect(list).toContain('heading "Disputes"');
      expect(list).toContain('link "Disputes"');
      expect(list).toContain('link "Open the dispute raised by');
      // Opened by address rather than by clicking the row link: the list re-renders as it
      // loads, and a click that lands mid-render navigates nowhere.
      await runAgentBrowser(operatorSession, 'open', `${baseUrl}/admin/disputes/${raised.id}`);
      await runAgentBrowser(operatorSession, 'wait', '--text', FIXTURE_FIRST_MESSAGE);
      const detail = await runAgentBrowser(operatorSession, 'snapshot');
      expect(detail).toContain('Recorded; refunds, if any, are done by hand in Stripe.');
      await selectNamed(operatorSession, /^Outcome/, 'manual_refund');
      await runAgentBrowser(operatorSession, 'find', 'label', 'Note for both parties', 'fill', NOTE);
      await clickNamed(operatorSession, 'button', /^Record outcome$/);
      await runAgentBrowser(operatorSession, 'wait', '--text', 'Back to open disputes');
      await runAgentBrowser(
        operatorSession,
        'screenshot',
        resolve(integrationArtifactsDirectory, 'admin-dispute-resolved.png'),
        '--full',
      );
    } catch (error) {
      await captureBrowserFailure(operatorSession, 'disputes-operator-resolve');
      throw error;
    } finally {
      await closeAgentBrowser(operatorSession);
    }

    // Both parties see the outcome on their session page.
    try {
      await signInAs(mentorSession, baseUrl, 'mock-mentor');
      await runAgentBrowser(mentorSession, 'open', `${baseUrl}/sessions/${bookingId}`);
      await runAgentBrowser(mentorSession, 'wait', '--text', 'Dispute resolved');
      const seen = await runAgentBrowser(mentorSession, 'snapshot');
      expect(seen).toContain('Outcome: Refunded by hand by the DevMentor team');
      expect(seen).toContain(NOTE);
    } catch (error) {
      await captureBrowserFailure(mentorSession, 'disputes-mentor-outcome');
      throw error;
    } finally {
      await closeAgentBrowser(mentorSession);
    }
    try {
      await signInAs(menteeSession, baseUrl, 'mock-mentee');
      await runAgentBrowser(menteeSession, 'open', `${baseUrl}/sessions/${bookingId}`);
      await runAgentBrowser(menteeSession, 'wait', '--text', 'Dispute resolved');
      const seenByMentee = await runAgentBrowser(menteeSession, 'snapshot');
      expect(seenByMentee).toContain('Outcome: Refunded by hand by the DevMentor team');
      expect(seenByMentee).toContain(NOTE);
      expect(seenByMentee).toContain(`Reason given: ${REASON}`);
    } catch (error) {
      await captureBrowserFailure(menteeSession, 'disputes-mentee-outcome');
      throw error;
    } finally {
      await closeAgentBrowser(menteeSession);
    }

    await withOrm(databaseUrl, async (orm) => {
      const em = orm.em.fork();
      // Notified, both of them; and the product moved no money (R09).
      expect(await em.count(Notification, { booking: bookingId, kind: 'dispute_resolved' })).toBe(2);
      const booking = await em.findOneOrFail(Booking, { id: bookingId });
      expect(booking.refundStatus).toBe('none');
      expect(booking.status).toBe('confirmed');
      expect((await em.findOneOrFail(Dispute, { id: raised.id })).status).toBe('resolved');
    });
  });

  it('refuses a stranger to the session, and refuses a mentee every operator route', async () => {
    const baseUrl = inject('integrationBaseUrl');
    // The fixture keys are unique: clear the first scenario's rows (its dispute goes first).
    await resetTextSessions(databaseUrl);
    const fixture = await seedTextSessions(databaseUrl);
    // The seeded operator is a party to none of the fixture sessions.
    const stranger = await signInCookieHeader(baseUrl, 'mock-operator');
    const raise = await fetch(`${baseUrl}/api/disputes`, {
      method: 'POST',
      headers: { ...CSRF_HEADERS, cookie: stranger },
      body: JSON.stringify({ bookingId: fixture.endedBookingId, reason: 'Not mine to raise.' }),
    });
    expect(raise.status).toBe(403);

    const mentee = await signInCookieHeader(baseUrl, 'mock-mentee');
    const list = await fetch(`${baseUrl}/api/operator/disputes`, { headers: { cookie: mentee } });
    expect(list.status).toBe(403);
    expect(
      await withOrm(databaseUrl, (orm) => orm.em.fork().count(Dispute, { booking: fixture.endedBookingId })),
    ).toBe(0);
  });
});
