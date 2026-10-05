import { expect, vi } from 'vitest';
import { runAgentBrowser, signInCookieHeader } from '../agent-browser';
import { resetOtherMentor, seedOtherMentor } from './answer';
import { resetPublishedMentorProfile, seedOfferReadyMentor } from './mentor';
import { resetTextSessions, seedTextSessions } from './session';

/** Everything an API scenario about one ended session needs, seeded in the one order that works. */
export interface SessionScenario {
  slug: string;
  bookingId: string;
  unpaidBookingId: string;
  menteeCookie: string;
  mentorCookie: string;
  operatorCookie: string;
  otherMentorCookie: string;
}

/**
 * The bookable page first: seeding it clears the mentor's bookings, so the sessions are planted
 * after it. The ended session is the one a written answer and a note are owed on.
 */
export async function seedSessionScenario(
  baseUrl: string,
  databaseUrl: string,
): Promise<SessionScenario> {
  const published = await seedOfferReadyMentor(databaseUrl);
  const fixture = await seedTextSessions(databaseUrl);
  return {
    slug: published.slug,
    bookingId: fixture.endedBookingId,
    unpaidBookingId: fixture.unpaidBookingId,
    menteeCookie: await signInCookieHeader(baseUrl, 'mock-mentee'),
    mentorCookie: await signInCookieHeader(baseUrl, 'mock-mentor'),
    operatorCookie: await signInCookieHeader(baseUrl, 'mock-operator'),
    otherMentorCookie: await seedOtherMentor(baseUrl, databaseUrl),
  };
}

/** Undo `seedSessionScenario`, bookings first because a published profile outlives its bookings. */
export async function resetSessionScenario(databaseUrl: string): Promise<void> {
  await resetTextSessions(databaseUrl);
  await resetOtherMentor(databaseUrl);
  await resetPublishedMentorProfile(databaseUrl);
}

/** The kinds of the signed-in user's notifications, in the order the route returns them. */
export async function unreadKinds(baseUrl: string, cookie: string): Promise<string[]> {
  const response = await fetch(`${baseUrl}/api/notifications`, { headers: { cookie } });
  const payload = (await response.json()) as { data: { kind: string }[] };
  return payload.data.map((notification) => notification.kind);
}

/** Both public mentor payloads still list the mentor and carry none of the private strings. */
export async function expectOutOfPublicPayloads(
  baseUrl: string,
  slug: string,
  leaks: string[],
): Promise<void> {
  for (const path of ['/api/mentors', `/api/mentors/${slug}`]) {
    const response = await fetch(`${baseUrl}${path}`);
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toContain(slug);
    for (const leak of leaks) expect(text).not.toContain(leak);
  }
}

/**
 * Poll the accessibility snapshot for a pattern. `agent-browser wait --text` matches the
 * rendered text, so a status chip capitalised by CSS never matches the DOM string; a bare
 * snapshot right after `open` can still be the page before it hydrated.
 */
export async function snapshotMatching(session: string, pattern: RegExp): Promise<string> {
  let latest = '';
  await vi.waitFor(async () => {
    latest = await runAgentBrowser(session, 'snapshot');
    expect(latest).toMatch(pattern);
  }, { timeout: 30_000, interval: 500 });
  return latest;
}
