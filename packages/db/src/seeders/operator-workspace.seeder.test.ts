import type { EntityManager } from '@mikro-orm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Booking } from '../entities/bookings/booking.entity';
import { Invitation } from '../entities/invitations/invitation.entity';
import { InvitationBatch } from '../entities/invitations/invitation-batch.entity';
import { MentorProfile } from '../entities/mentors/mentor-profile.entity';
import { Notification } from '../entities/notifications/notification.entity';
import { SessionNote } from '../entities/notes/session-note.entity';
import { Payout } from '../entities/payments/payout.entity';
import { SessionMessage } from '../entities/sessions/session-message.entity';
import { Slot } from '../entities/availability/slot.entity';
import { User } from '../entities/auth/user.entity';
import { SEED_MENTEE_EMAIL, SEED_MOCK_MENTOR_EMAIL, SEED_OPERATOR_EMAIL } from './database.seeder';
import {
  OPERATOR_BOOKINGS,
  OPERATOR_INVITATIONS,
  OPERATOR_OFFER,
  OPERATOR_WORKSPACE_PREREQUISITE,
  OperatorWorkspaceSeeder,
  fixtureStart,
  invitationTokenHash,
} from './operator-workspace.seeder';

const NOW = new Date('2026-11-05T14:00:00.000Z');
const DAY = 86_400_000;
const OPERATOR = { id: 'operator-id', email: SEED_OPERATOR_EMAIL };
const MENTEE = { id: 'mentee-id', email: SEED_MENTEE_EMAIL };
const MOCK_MENTOR = { id: 'mock-mentor-id', email: SEED_MOCK_MENTOR_EMAIL };

interface Created {
  entity: unknown;
  data: Record<string, unknown>;
}

function makeEm({
  users = { [SEED_OPERATOR_EMAIL]: OPERATOR, [SEED_MENTEE_EMAIL]: MENTEE, [SEED_MOCK_MENTOR_EMAIL]: MOCK_MENTOR } as Record<string, unknown>,
  previousBooking = null as { id: string; slot: { id: string } } | null,
  previousInvitations = [] as { batch: unknown }[],
  newestBatch = undefined as { number: number } | undefined,
} = {}) {
  const created: Created[] = [];
  const deleted: { entity: unknown; where: Record<string, unknown> }[] = [];
  const em = {
    findOne: vi.fn(async (entity: unknown, where: Record<string, unknown>) => {
      if (entity === User) return users[where.email as string] ?? null;
      if (entity === MentorProfile) return null;
      if (entity === Booking) return previousBooking;
      throw new Error('unexpected findOne');
    }),
    find: vi.fn(async (entity: unknown) => {
      if (entity === Invitation) return previousInvitations;
      if (entity === InvitationBatch) return newestBatch === undefined ? [] : [newestBatch];
      throw new Error('unexpected find');
    }),
    nativeDelete: vi.fn(async (entity: unknown, where: Record<string, unknown>) => {
      deleted.push({ entity, where });
      return 1;
    }),
    create: vi.fn((entity: unknown, data: Record<string, unknown>) => {
      created.push({ entity, data });
      return { id: `created-${created.length}`, ...data };
    }),
  };
  return { em: em as unknown as EntityManager, created, deleted };
}

const createdOf = (created: Created[], entity: unknown) =>
  created.filter((item) => item.entity === entity).map((item) => item.data);

const bookingByKey = (created: Created[], key: string) =>
  createdOf(created, Booking).find((b) => b.stripeCheckoutSessionId === key)!;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe('fixtureStart', () => {
  it('reads a relative start in minutes and an absolute one as a UTC day and hour', () => {
    expect(fixtureStart({ minutesFromNow: -10 }, NOW).toISOString()).toBe('2026-11-05T13:50:00.000Z');
    expect(fixtureStart({ day: 2, hourUtc: 12 }, NOW).toISOString()).toBe('2026-11-07T12:00:00.000Z');
  });
});

describe('fixtures', () => {
  it('never puts an upcoming booking on an hour the operator also offers', () => {
    for (const fixture of OPERATOR_BOOKINGS) {
      if ('hourUtc' in fixture.start) expect(OPERATOR_OFFER.hoursUtc).not.toContain(fixture.start.hourUtc);
    }
  });

  it('keys every invitation by a distinct 64-character token hash', () => {
    const hashes = OPERATOR_INVITATIONS.map(invitationTokenHash);
    expect(new Set(hashes).size).toBe(OPERATOR_INVITATIONS.length);
    expect(hashes.every((hash) => /^[0-9a-f]{64}$/.test(hash))).toBe(true);
  });
});

describe('OperatorWorkspaceSeeder', () => {
  it.each([SEED_OPERATOR_EMAIL, SEED_MENTEE_EMAIL, SEED_MOCK_MENTOR_EMAIL])(
    'refuses to run without the base seed (%s missing)',
    async (missing) => {
      const users: Record<string, unknown> = {
        [SEED_OPERATOR_EMAIL]: OPERATOR,
        [SEED_MENTEE_EMAIL]: MENTEE,
        [SEED_MOCK_MENTOR_EMAIL]: MOCK_MENTOR,
      };
      delete users[missing];
      const harness = makeEm({ users });

      await expect(new OperatorWorkspaceSeeder().run(harness.em)).rejects.toThrow(OPERATOR_WORKSPACE_PREREQUISITE);
      expect(harness.created).toHaveLength(0);
    },
  );

  it('publishes the operator offer with slots on the operator hours', async () => {
    const harness = makeEm();

    await new OperatorWorkspaceSeeder().run(harness.em);

    const [profile] = createdOf(harness.created, MentorProfile);
    expect(profile).toMatchObject({
      user: OPERATOR,
      slug: 'mock-operator',
      price25Cents: 20_000,
      price50Cents: 38_000,
      publishedAt: NOW,
      lastPublishedAvailabilityAt: NOW,
    });
    expect(profile).not.toHaveProperty('weekdays');
    expect(profile).not.toHaveProperty('displayName');
  });

  it('plants one booking per fixture with the mock mentee, priced and split by the fee', async () => {
    const harness = makeEm();

    await new OperatorWorkspaceSeeder().run(harness.em);

    const bookings = createdOf(harness.created, Booking);
    expect(bookings.map((b) => b.stripeCheckoutSessionId)).toEqual(OPERATOR_BOOKINGS.map((f) => f.key));
    expect(bookings.every((b) => b.mentee === MENTEE && b.currency === 'PLN')).toBe(true);
    expect(bookingByKey(harness.created, 'operator-fixture-upcoming-25')).toMatchObject({
      priceCents: 20_000,
      amountPaidCents: 20_000,
      feePercentApplied: 20,
      platformFeeCents: 4_000,
      mentorShareCents: 16_000,
      expiresAt: null,
      startsAt: new Date('2026-11-07T12:00:00.000Z'),
      endsAt: new Date('2026-11-07T12:25:00.000Z'),
    });
    expect(bookingByKey(harness.created, 'operator-fixture-open')).toMatchObject({ priceCents: 38_000, lengthMinutes: 50 });
  });

  it('leaves the expired booking unpaid and refunds the cancelled one', async () => {
    const harness = makeEm();

    await new OperatorWorkspaceSeeder().run(harness.em);

    const expired = bookingByKey(harness.created, 'operator-fixture-expired');
    expect(expired).toMatchObject({ status: 'expired', bookedAt: null, paidAt: null });
    expect(expired.expiresAt).toEqual(new Date(NOW.getTime() - 3_600_000));
    expect(expired).not.toHaveProperty('amountPaidCents');

    const cancelled = bookingByKey(harness.created, 'operator-fixture-cancelled');
    expect(cancelled).toMatchObject({
      status: 'cancelled',
      refundStatus: 'refunded',
      refundedAmountCents: 38_000,
      stripeRefundId: 're_operator-fixture-cancelled',
      cancelledAt: new Date(NOW.getTime() - DAY),
    });
    expect(bookingByKey(harness.created, 'operator-fixture-open')).not.toHaveProperty('refundStatus');
  });

  it('writes answers, messages, note versions, payouts and notifications', async () => {
    const harness = makeEm();

    await new OperatorWorkspaceSeeder().run(harness.em);

    const awaiting = bookingByKey(harness.created, 'operator-fixture-note-awaiting');
    expect(awaiting.writtenAnswer).toContain('two passes');
    expect(bookingByKey(harness.created, 'operator-fixture-answer-owed')).not.toHaveProperty('writtenAnswer');

    const messages = createdOf(harness.created, SessionMessage);
    expect(messages.map((m) => (m.author as { id: string }).id)).toEqual([
      'mentee-id', 'mentee-id', 'operator-id', 'mentee-id',
    ]);
    // A future session's messages are dated before now, not at its future start.
    expect((messages[0]!.createdAt as Date).getTime()).toBe(NOW.getTime() + 60_000);

    const notes = createdOf(harness.created, SessionNote);
    expect(notes.map((n) => [n.version, n.status, n.declineComment === null, n.decidedAt === null])).toEqual([
      [1, 'awaiting_approval', true, true],
      [1, 'approved', true, false],
      [1, 'declined', false, false],
      [2, 'declined', false, false],
    ]);

    const payouts = createdOf(harness.created, Payout);
    expect(payouts.map((p) => [p.status, p.heldReason, p.stripeTransferId])).toEqual([
      ['held', 'connect_onboarding_incomplete', null],
      ['held', 'connect_onboarding_incomplete', null],
      ['transferred', null, 'tr_operator-fixture-note-approved'],
      ['failed', null, null],
    ]);
    expect(payouts[0]!.amountCents).toBe(16_000);

    const notifications = createdOf(harness.created, Notification);
    expect(notifications.every((n) => n.user === OPERATOR)).toBe(true);
    expect(notifications.map((n) => [n.kind, n.readAt === null])).toEqual([
      ['booking_confirmed', true],
      ['booking_confirmed', false],
      ['payout_held', true],
      ['note_approved', false],
      ['note_declined', true],
      ['booking_cancelled', true],
    ]);
  });

  it('deletes a previous run of each booking with its dependants before recreating it', async () => {
    const harness = makeEm({ previousBooking: { id: 'old-booking', slot: { id: 'old-slot' } } });

    await new OperatorWorkspaceSeeder().run(harness.em);

    const firstDeletes = harness.deleted.slice(0, 6).map((d) => [d.entity, d.where]);
    expect(firstDeletes).toEqual([
      [SessionMessage, { booking: 'old-booking' }],
      [SessionNote, { booking: 'old-booking' }],
      [Payout, { booking: 'old-booking' }],
      [Notification, { booking: 'old-booking' }],
      [Booking, { id: 'old-booking' }],
      [Slot, { id: 'old-slot' }],
    ]);
    expect(createdOf(harness.created, Booking)).toHaveLength(OPERATOR_BOOKINGS.length);
  });

  it('opens batch 1 with one invitation per state on a first run', async () => {
    const harness = makeEm();

    await new OperatorWorkspaceSeeder().run(harness.em);

    const [batch] = createdOf(harness.created, InvitationBatch);
    expect(batch).toMatchObject({ number: 1, openedBy: OPERATOR, resumedAt: null });

    const invitations = createdOf(harness.created, Invitation);
    expect(invitations.map((i) => i.tokenHash)).toEqual(OPERATOR_INVITATIONS.map(invitationTokenHash));
    const byEmail = (email: string) => invitations.find((i) => i.email === email)!;

    expect(byEmail('ewa.lis@invited.devmentor.test')).toMatchObject({
      acceptedAt: null, acceptedBy: null, publishDueAt: null, revokedAt: null,
      expiresAt: new Date(NOW.getTime() + 7 * DAY),
    });
    expect(byEmail('kenji.sato@invited.devmentor.test').expiresAt).toEqual(new Date(NOW.getTime() - DAY));
    expect(byEmail('nina.berg@invited.devmentor.test').revokedAt).toEqual(new Date(NOW.getTime() - DAY));
    expect(byEmail(SEED_OPERATOR_EMAIL)).toMatchObject({
      acceptedBy: OPERATOR,
      acceptedAt: new Date(NOW.getTime() - 3 * DAY),
      publishDueAt: new Date(NOW.getTime() + 4 * DAY),
    });
    expect(byEmail(SEED_MOCK_MENTOR_EMAIL)).toMatchObject({
      acceptedBy: MOCK_MENTOR,
      acceptedAt: new Date(NOW.getTime() - 10 * DAY),
      publishDueAt: new Date(NOW.getTime() - 3 * DAY),
    });
    // `create` hands back `{ id, ...data }`, and that returned batch is what every row joins.
    expect(new Set(invitations.map((i) => i.batch)).size).toBe(1);
    expect(invitations[0]!.batch).toMatchObject({ number: 1, openedBy: OPERATOR });
  });

  it('numbers a new batch after the highest existing one', async () => {
    const harness = makeEm({ newestBatch: { number: 4 } });

    await new OperatorWorkspaceSeeder().run(harness.em);

    expect(createdOf(harness.created, InvitationBatch)[0]!.number).toBe(5);
  });

  it('reuses the previous batch and replaces its fixture invitations on a re-run', async () => {
    const previousBatch = { id: 'batch-1' };
    const harness = makeEm({ previousInvitations: [{ batch: previousBatch }] });

    await new OperatorWorkspaceSeeder().run(harness.em);

    expect(createdOf(harness.created, InvitationBatch)).toHaveLength(0);
    expect(harness.deleted).toContainEqual({
      entity: Invitation,
      where: { tokenHash: { $in: OPERATOR_INVITATIONS.map(invitationTokenHash) } },
    });
    expect(createdOf(harness.created, Invitation).every((i) => i.batch === previousBatch)).toBe(true);
  });
});
