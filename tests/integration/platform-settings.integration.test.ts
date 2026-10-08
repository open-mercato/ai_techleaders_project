import { resolve } from 'node:path';
import { MentorProfile, PlatformSettings } from '@devmentor/db';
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
import { CSRF_HEADERS, bookAndPay, clearBookingData, readBooking, withOrm } from './fixtures/booking';
import {
  resetPublishedMentorProfile,
  seedFutureMentorSlot,
  seedOfferReadyMentor,
} from './fixtures/mentor';

/**
 * TC-SETTINGS-001 (E05-S02, #31): the operator edits the price policy on `/admin/settings`.
 * Tightening a bound flags an existing price without changing it (R08), and a fee change
 * reaches the next confirmed booking (R10, snapshotted at confirmation). Nobody else may
 * read or write the policy.
 *
 * The scenario restores the seeded policy in `afterAll`, because every price surface in the
 * other scenarios reads this one row.
 */

async function restoreDefaultPolicy(databaseUrl: string): Promise<void> {
  await withOrm(databaseUrl, async (orm) => {
    await orm.em.fork().nativeUpdate(
      PlatformSettings,
      { id: 1 },
      {
        minPrice25Cents: 9_000,
        maxPrice25Cents: 60_000,
        minPrice50Cents: 18_000,
        maxPrice50Cents: 120_000,
        feePercent: 20,
        updatedBy: null,
      },
    );
  });
}

describe('TC-SETTINGS-001 price bounds and the platform fee', () => {
  const databaseUrl = inject('integrationDatabaseUrl');
  const operatorSession = `settings-operator-${process.pid}`;
  const mentorSession = `settings-mentor-${process.pid}`;

  afterAll(async () => {
    await restoreDefaultPolicy(databaseUrl);
    await clearBookingData(databaseUrl);
    await resetPublishedMentorProfile(databaseUrl);
  });

  it('flags a price the new bounds exclude, keeps it, and charges the new fee on the next booking', async () => {
    const baseUrl = inject('integrationBaseUrl');
    const mentor = await seedOfferReadyMentor(databaseUrl);
    const slot = await seedFutureMentorSlot(databaseUrl, mentor.profileId);

    try {
      await signInAs(operatorSession, baseUrl, 'mock-operator');
      await runAgentBrowser(operatorSession, 'open', `${baseUrl}/admin/settings`);
      await runAgentBrowser(operatorSession, 'wait', '--text', 'Price policy');
      const before = await runAgentBrowser(operatorSession, 'snapshot');
      expect(before).toContain('heading "Settings"');
      expect(before).toContain('link "Settings"');
      expect(before).toContain('Currency: PLN');
      expect(before).not.toContain('cell "Mock Mentor"');

      // The seeded mentor charges PLN 90.00 for 25 minutes; a PLN 100 minimum excludes it.
      await runAgentBrowser(operatorSession, 'find', 'label', '25-minute minimum (PLN)', 'fill', '100');
      await runAgentBrowser(operatorSession, 'find', 'label', 'Platform fee (%)', 'fill', '15');
      await clickNamed(operatorSession, 'button', /^Save settings$/);
      await runAgentBrowser(operatorSession, 'wait', '--text', 'Settings saved.');
      await runAgentBrowser(operatorSession, 'wait', '--text', 'Mock Mentor');

      const after = await runAgentBrowser(operatorSession, 'snapshot');
      expect(after).toContain('cell "Mock Mentor"');
      expect(after).toContain('PLN 90.00');
      expect(after).toContain('Outside the bounds');
      expect(after).toContain('Last changed by Mock Operator');
      await runAgentBrowser(
        operatorSession,
        'screenshot',
        resolve(integrationArtifactsDirectory, 'admin-settings-flagged.png'),
        '--full',
      );
    } catch (error) {
      await captureBrowserFailure(operatorSession, 'platform-settings-operator');
      throw error;
    } finally {
      await closeAgentBrowser(operatorSession);
    }

    // Flagged, never changed (R08).
    const stored = await withOrm(databaseUrl, (orm) =>
      orm.em.fork().findOneOrFail(MentorProfile, { id: mentor.profileId }));
    expect(stored.price25Cents).toBe(9_000);

    // The next confirmed session snapshots the new 15% fee.
    const booking = await bookAndPay(baseUrl, databaseUrl, slot.slotId, { eventId: `evt_settings_${process.pid}` });
    const confirmed = await readBooking(databaseUrl, booking.id);
    expect(confirmed.status).toBe('confirmed');
    expect(confirmed.feePercentApplied).toBe(15);
    expect(confirmed.platformFeeCents).toBe(1_350);
    expect(confirmed.mentorShareCents).toBe(7_650);
  });

  it('refuses a mentor on the screen and on both routes, writing nothing', async () => {
    const baseUrl = inject('integrationBaseUrl');
    const mentor = await signInCookieHeader(baseUrl, 'mock-mentor');

    const read = await fetch(`${baseUrl}/api/operator/settings`, { headers: { cookie: mentor } });
    expect(read.status).toBe(403);
    const write = await fetch(`${baseUrl}/api/operator/settings`, {
      method: 'PUT',
      headers: { ...CSRF_HEADERS, cookie: mentor },
      body: JSON.stringify({ min25: 1, max25: 2, min50: 1, max50: 2, feePercent: 0 }),
    });
    expect(write.status).toBe(403);
    const policy = await withOrm(databaseUrl, (orm) =>
      orm.em.fork().findOneOrFail(PlatformSettings, { id: 1 }));
    expect(policy.feePercent).not.toBe(0);

    try {
      await signInAs(mentorSession, baseUrl, 'mock-mentor');
      await runAgentBrowser(mentorSession, 'open', `${baseUrl}/admin/settings`);
      const landed = await runAgentBrowser(mentorSession, 'get', 'url');
      expect(new URL(landed).pathname).not.toBe('/admin/settings');
    } catch (error) {
      await captureBrowserFailure(mentorSession, 'platform-settings-mentor');
      throw error;
    } finally {
      await closeAgentBrowser(mentorSession);
    }
  });

  it('refuses an inverted bound and a fee above 100% with field errors', async () => {
    const baseUrl = inject('integrationBaseUrl');
    const operator = await signInCookieHeader(baseUrl, 'mock-operator');
    const response = await fetch(`${baseUrl}/api/operator/settings`, {
      method: 'PUT',
      headers: { ...CSRF_HEADERS, cookie: operator },
      body: JSON.stringify({ min25: 700, max25: 600, min50: 180, max50: 1_200, feePercent: 101 }),
    });
    const body = (await response.json()) as { error: { fieldErrors: Record<string, string[]> } };
    expect(response.status).toBe(422);
    expect(Object.keys(body.error.fieldErrors).sort()).toEqual(['feePercent', 'min25']);
  });
});
