import { resolve } from 'node:path';
import { afterEach, describe, expect, inject, it } from 'vitest';
import {
  captureBrowserFailure,
  closeAgentBrowser,
  integrationArtifactsDirectory,
  runAgentBrowser,
  signInAs,
  signInCookieHeader,
} from './agent-browser';
import { expectAbsent } from './assertions';
import { clickNamed } from './browser-actions';
import { CSRF_HEADERS, bookAndPay, clearBookingData, readBooking } from './fixtures/booking';
import {
  resetPublishedMentorProfile,
  seedFutureMentorSlot,
  seedOfferReadyMentor,
} from './fixtures/mentor';

/**
 * E03-S01 (#20) and E03-S02 (#21): finding a mentor, and reserving one of their times.
 */
describe('TC-BOOKING-001 discovery and reservation', () => {
  const session = `mentor-booking-${process.pid}`;
  const databaseUrl = inject('integrationDatabaseUrl');

  afterEach(async () => {
    await closeAgentBrowser(session);
    await clearBookingData(databaseUrl);
    await resetPublishedMentorProfile(databaseUrl);
  });

  it('lists a bookable mentor by tag, with no search and no ranking', async () => {
    const baseUrl = inject('integrationBaseUrl');
    const mentor = await seedOfferReadyMentor(databaseUrl);

    try {
      await runAgentBrowser(session, 'open', `${baseUrl}/mentors`);
      const listed = await runAgentBrowser(session, 'snapshot');
      expect(listed).toContain('Mock Mentor');
      expect(listed).toContain('PLN 90.00');
      expect(listed).toContain('PLN 180.00');

      // R13 and N02 are negative criteria, so they are asserted as absences — with a
      // positive control, so an empty snapshot cannot pass.
      expectAbsent(
        listed,
        { role: 'searchbox' },
        { tree: 'the public mentor list', provenBy: [{ role: 'heading', text: 'Find a mentor' }] },
      );
      expectAbsent(
        listed,
        { text: /rating|review|score|featured/i },
        { tree: 'the public mentor list', provenBy: [{ role: 'heading', text: 'Find a mentor' }] },
      );

      // The mentor carries TypeScript and AI agents, so one tag keeps them and another
      // removes them.
      await runAgentBrowser(session, 'open', `${baseUrl}/mentors?tag=TypeScript`);
      expect(await runAgentBrowser(session, 'snapshot')).toContain('Mock Mentor');

      await runAgentBrowser(session, 'open', `${baseUrl}/mentors?tag=Python`);
      const empty = await runAgentBrowser(session, 'snapshot');
      expect(empty).toContain('No mentors with Python are bookable right now');
      expect(empty).not.toContain('Mock Mentor');

      expect(mentor.slug).toMatch(/^mock-mentor-/);
    } catch (error) {
      await captureBrowserFailure(session, 'mentor-list');
      throw error;
    }
  });

  it('shows a mentee the price for the length they chose before they pay', async () => {
    const baseUrl = inject('integrationBaseUrl');
    const mentor = await seedOfferReadyMentor(databaseUrl);

    try {
      // Signed out: the panel is offered rather than refused, and promises nothing.
      await runAgentBrowser(session, 'open', `${baseUrl}/m/${mentor.slug}`);
      const signedOut = await runAgentBrowser(session, 'snapshot');
      expect(signedOut).toContain('Book a session');
      expect(signedOut).toContain('Sessions are text only');
      expectAbsent(
        signedOut,
        { text: /within an hour|as soon as|fast reply|quick answer/i },
        {
          tree: 'the signed-out booking panel',
          provenBy: [{ role: 'heading', text: 'Book a session' }],
        },
      );

      await signInAs(session, baseUrl, 'mock-mentee');
      await runAgentBrowser(session, 'open', `${baseUrl}/m/${mentor.slug}`);
      await clickNamed(session, 'button', /^\d{2}:\d{2}$/);
      await clickNamed(session, 'button', /50 minutes/);

      const summary = await runAgentBrowser(session, 'snapshot');
      expect(summary).toContain('Your session with Mock Mentor');
      expect(summary).toContain('50-minute text session');
      // The mentor's own price for the length chosen, shown before anything is charged.
      expect(summary).toContain('PLN 180.00');

      await clickNamed(session, 'button', /Continue to payment/);
      await runAgentBrowser(session, 'wait', '--text', 'Your payment was sent');
      await runAgentBrowser(
        session,
        'screenshot',
        resolve(integrationArtifactsDirectory, 'booking-reserved.png'),
        '--full',
      );
    } catch (error) {
      await captureBrowserFailure(session, 'booking-pick');
      throw error;
    }
  });

  it('gives one slot to one mentee when two reserve it at the same instant', async () => {
    const baseUrl = inject('integrationBaseUrl');
    const mentor = await seedOfferReadyMentor(databaseUrl);
    const cookie = await signInCookieHeader(baseUrl, 'mock-mentee');

    const reserve = () => fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { ...CSRF_HEADERS, cookie },
      body: JSON.stringify({ slotId: mentor.slotId, lengthMinutes: 25 }),
    });

    // Genuinely concurrent: the two requests are in flight together, so the winner is
    // decided by `bookings_active_slot_unique` rather than by a check the loser also passed.
    const [first, second] = await Promise.all([reserve(), reserve()]);
    const statuses = [first.status, second.status].sort((a, b) => a - b);

    expect(statuses).toEqual([200, 409]);
  });

  /**
   * The occupancy guarantee E02 handed E03 by name
   * (`.ai/specs/2026-09-08-mentors-become-bookable.md`): overlapping active sessions for one
   * mentor must be impossible. The slot index cannot deliver it, because a slot is booked at
   * 25 **or** 50 minutes and E02 publishes slots with no minimum gap — so these two go
   * through the real routes against real PostgreSQL, which is the only place the mentor-profile
   * lock, the interval query and `bookings_ends_at_matches_length` all actually run.
   */
  it('refuses a published time that a longer paid session already runs through', async () => {
    const baseUrl = inject('integrationBaseUrl');
    const mentor = await seedOfferReadyMentor(databaseUrl);
    const firstStart = new Date(mentor.startsAt);
    // 30 minutes later: inside a 50-minute session, and a perfectly legal thing to publish.
    const overlapped = await seedFutureMentorSlot(
      databaseUrl,
      mentor.profileId,
      new Date(firstStart.getTime() + 30 * 60_000),
    );
    const cookie = await signInCookieHeader(baseUrl, 'mock-mentee');

    // Pay for 50 minutes, so the mentor is occupied from firstStart to firstStart + 50.
    await bookAndPay(baseUrl, databaseUrl, mentor.slotId, { lengthMinutes: 50 });

    const clashing = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { ...CSRF_HEADERS, cookie },
      body: JSON.stringify({ slotId: overlapped.slotId, lengthMinutes: 25 }),
    });

    expect(clashing.status).toBe(409);
    // Refused for the mentor's sake, but worded for the mentee: which other hours this
    // mentor has sold is none of their business.
    expect(await clashing.text()).toContain('This time has just been taken');
  });

  it('lets the next session start exactly when the previous one ends', async () => {
    const baseUrl = inject('integrationBaseUrl');
    const mentor = await seedOfferReadyMentor(databaseUrl);
    const firstStart = new Date(mentor.startsAt);
    // Back-to-back, not overlapping: the intervals are half-open, so touching is a
    // timetable rather than a double booking.
    const adjacent = await seedFutureMentorSlot(
      databaseUrl,
      mentor.profileId,
      new Date(firstStart.getTime() + 50 * 60_000),
    );
    const cookie = await signInCookieHeader(baseUrl, 'mock-mentee');

    await bookAndPay(baseUrl, databaseUrl, mentor.slotId, { lengthMinutes: 50 });

    const adjoining = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { ...CSRF_HEADERS, cookie },
      body: JSON.stringify({ slotId: adjacent.slotId, lengthMinutes: 25 }),
    });

    expect(adjoining.status).toBe(200);
  });

  /**
   * #74: the read side of the occupancy rule. A time somebody has paid for is shown, disabled,
   * with its reason; a time that a longer session would run past offers only the length that
   * fits, and that length books without a 409; and the mentor cannot remove a sold time.
   */
  it('stops offering a booked time, and refuses removing it', async () => {
    const baseUrl = inject('integrationBaseUrl');
    const mentor = await seedOfferReadyMentor(databaseUrl);
    const firstStart = new Date(mentor.startsAt);
    // 30 minutes later: a 25-minute session at firstStart fits before it, a 50-minute one does not.
    const later = await seedFutureMentorSlot(
      databaseUrl,
      mentor.profileId,
      new Date(firstStart.getTime() + 30 * 60_000),
    );
    const sold = await bookAndPay(baseUrl, databaseUrl, later.slotId, { lengthMinutes: 25 });

    const publicPage = await fetch(`${baseUrl}/api/mentors/${mentor.slug}`);
    const { data } = (await publicPage.json()) as {
      data: { slots: { id: string; viableLengths: number[] }[] };
    };
    expect(data.slots.map((slot) => [slot.id, slot.viableLengths])).toEqual([
      [mentor.slotId, [25]],
      [later.slotId, []],
    ]);

    try {
      await signInAs(session, baseUrl, 'mock-mentee');
      await runAgentBrowser(session, 'open', `${baseUrl}/m/${mentor.slug}`);
      const offered = await runAgentBrowser(session, 'snapshot');
      expect(offered).toContain('Already booked.');

      // The earlier time is still choosable, but only for the length that fits.
      await clickNamed(session, 'button', /^\d{2}:\d{2}$/);
      const lengths = await runAgentBrowser(session, 'snapshot');
      expect(lengths).toContain('Runs into a session that is already booked.');
      await clickNamed(session, 'button', /25 minutes/);
      await clickNamed(session, 'button', /Continue to payment/);
      await runAgentBrowser(session, 'wait', '--text', 'Your payment was sent');
      await runAgentBrowser(
        session,
        'screenshot',
        resolve(integrationArtifactsDirectory, 'booking-booked-slot-not-offered.png'),
        '--full',
      );
    } catch (error) {
      await captureBrowserFailure(session, 'booking-booked-slot');
      throw error;
    }

    const mentorCookie = await signInCookieHeader(baseUrl, 'mock-mentor');
    const owned = await fetch(`${baseUrl}/api/availability/slots`, {
      headers: { cookie: mentorCookie },
    });
    const timetable = (await owned.json()) as {
      data: { id: string; booking: { id: string; status: string } | null }[];
    };
    expect(timetable.data.find((slot) => slot.id === later.slotId)?.booking)
      .toMatchObject({ id: sold.id, status: 'confirmed' });

    const removal = await fetch(`${baseUrl}/api/availability/slots/${later.slotId}`, {
      method: 'DELETE',
      headers: { ...CSRF_HEADERS, cookie: mentorCookie },
    });
    expect(removal.status).toBe(409);
    expect(await removal.text()).toContain('This time is booked for a 25-minute session on');
    expect((await readBooking(databaseUrl, sold.id)).status).toBe('confirmed');
  });
});
