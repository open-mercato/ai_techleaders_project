import { createHash } from 'node:crypto';
import type { EntityManager } from '@mikro-orm/core';
import { Seeder } from '@mikro-orm/seeder';
import { Booking } from '../entities/bookings/booking.entity';
import { Invitation } from '../entities/invitations/invitation.entity';
import { InvitationBatch } from '../entities/invitations/invitation-batch.entity';
import { Notification } from '../entities/notifications/notification.entity';
import type { NotificationKind } from '../entities/notifications/notification-kind';
import { SessionNote } from '../entities/notes/session-note.entity';
import { Payout } from '../entities/payments/payout.entity';
import { SessionMessage } from '../entities/sessions/session-message.entity';
import { Slot } from '../entities/availability/slot.entity';
import { User, type IUser } from '../entities/auth/user.entity';
import { SEED_MENTEE_EMAIL, SEED_MOCK_MENTOR_EMAIL, SEED_OPERATOR_EMAIL } from './database.seeder';
import { catalogSlotInstants, upsertPublishedOffer, type CatalogMentor } from './mentor-catalog.seeder';

export const OPERATOR_WORKSPACE_PREREQUISITE =
  'Run `npm run db:seed` first: this fixture needs the seeded mock operator, mock mentee and mock mentor.';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** The platform fee the default settings apply, used to split each fixture's payment. */
const FEE_PERCENT = 20;

/**
 * The operator's own offer. Its slot hours (08, 10, 14 UTC) never coincide with an upcoming
 * fixture booking (12 and 16 UTC), so no fixture booking sits on a slot that is also offered.
 */
export const OPERATOR_OFFER: CatalogMentor = {
  slug: 'mock-operator',
  displayName: 'Mock Operator',
  headline: 'Engineering manager, code review and career growth',
  bio: 'I run the DevMentor platform and mentor engineers moving into senior and lead roles. Bring a pull request, a design document or a career decision.',
  yearsOfExperience: 12,
  publicWorkUrl: 'https://github.com/example-operator',
  stackTags: ['TypeScript', 'React'],
  price25Cents: 20_000,
  price50Cents: 38_000,
  weekdays: [1, 2, 3, 4, 5],
  hoursUtc: [8, 10, 14],
};

type Start = { minutesFromNow: number } | { day: number; hourUtc: number };

interface NoteVersion {
  status: 'awaiting_approval' | 'approved' | 'declined';
  body: string;
  declineComment?: string;
}

export interface OperatorBookingFixture {
  /** Stored in `bookings.stripe_checkout_session_id`: a value no provider issues. */
  key: string;
  start: Start;
  lengthMinutes: 25 | 50;
  status: 'confirmed' | 'cancelled' | 'expired';
  messages?: readonly { author: 'mentee' | 'mentor'; body: string }[];
  answer?: string;
  notes?: readonly NoteVersion[];
  payout?: 'held' | 'transferred' | 'failed';
  /** Notifications for the operator about this booking; `read` marks one already seen. */
  notifications?: readonly { kind: NotificationKind; read: boolean }[];
}

const ANSWER =
  'Split the review into two passes.\n\n'
  + 'First read for structure: module boundaries, names, and where state lives. Leave style '
  + 'comments for the second pass, and batch them so the author can fix them in one commit.';

export const OPERATOR_BOOKINGS: readonly OperatorBookingFixture[] = [
  {
    key: 'operator-fixture-upcoming-25',
    start: { day: 2, hourUtc: 12 },
    lengthMinutes: 25,
    status: 'confirmed',
    messages: [{ author: 'mentee', body: 'I will share the pull request link before we start.' }],
    notifications: [{ kind: 'booking_confirmed', read: false }],
  },
  {
    key: 'operator-fixture-upcoming-50',
    start: { day: 4, hourUtc: 16 },
    lengthMinutes: 50,
    status: 'confirmed',
    notifications: [{ kind: 'booking_confirmed', read: true }],
  },
  {
    key: 'operator-fixture-open',
    start: { minutesFromNow: -10 },
    lengthMinutes: 50,
    status: 'confirmed',
    messages: [
      { author: 'mentee', body: 'My reviews take a whole afternoon. How do you keep them short?' },
      { author: 'mentor', body: 'Start with what the change is for. Can you paste the last review you wrote?' },
    ],
  },
  {
    key: 'operator-fixture-answer-owed',
    start: { minutesFromNow: -180 },
    lengthMinutes: 25,
    status: 'confirmed',
    messages: [{ author: 'mentee', body: 'Thanks, that helps. I will try two passes next week.' }],
    payout: 'held',
    notifications: [{ kind: 'payout_held', read: false }],
  },
  {
    key: 'operator-fixture-note-awaiting',
    start: { minutesFromNow: -1 * 24 * 60 },
    lengthMinutes: 25,
    status: 'confirmed',
    answer: ANSWER,
    notes: [{ status: 'awaiting_approval', body: 'Review in two passes: structure first, style second.\nFollow-up: time the next three reviews.' }],
    payout: 'held',
  },
  {
    key: 'operator-fixture-note-approved',
    start: { minutesFromNow: -2 * 24 * 60 },
    lengthMinutes: 50,
    status: 'confirmed',
    answer: ANSWER,
    notes: [{ status: 'approved', body: 'Promotion case: list three projects with measurable outcomes.\nFollow-up: draft the document by Friday.' }],
    payout: 'transferred',
    notifications: [{ kind: 'note_approved', read: true }],
  },
  {
    key: 'operator-fixture-note-declined',
    start: { minutesFromNow: -3 * 24 * 60 },
    lengthMinutes: 25,
    status: 'confirmed',
    answer: ANSWER,
    // Two declined versions, so the operator's decline counts show a session declined twice.
    notes: [
      { status: 'declined', body: 'We talked about code review.', declineComment: 'Name what we agreed to change.' },
      { status: 'declined', body: 'Review faster.', declineComment: 'Still too vague. Include the two-pass idea.' },
    ],
    payout: 'failed',
    notifications: [{ kind: 'note_declined', read: false }],
  },
  {
    key: 'operator-fixture-cancelled',
    start: { day: 3, hourUtc: 12 },
    lengthMinutes: 50,
    status: 'cancelled',
    notifications: [{ kind: 'booking_cancelled', read: false }],
  },
  {
    key: 'operator-fixture-expired',
    start: { day: 5, hourUtc: 12 },
    lengthMinutes: 25,
    status: 'expired',
  },
];

export interface InvitationFixture {
  /** Seeds the token hash, which is the fixture key: a re-run finds these rows by it. */
  key: string;
  email: string;
  stackTags: readonly ('TypeScript' | 'React' | 'Python' | 'AI agents')[];
  state: 'pending' | 'expired' | 'revoked' | 'accepted-published' | 'accepted-not-published';
}

/**
 * One invitation per state the batch screen distinguishes. The two accepted ones point at
 * the seeded operator (who has slots, so it published in time) and mock mentor (who has
 * none, so its window passed without a publication).
 */
export const OPERATOR_INVITATIONS: readonly InvitationFixture[] = [
  { key: 'pending-1', email: 'ewa.lis@invited.devmentor.test', stackTags: ['Python'], state: 'pending' },
  { key: 'pending-2', email: 'marco.rossi@invited.devmentor.test', stackTags: ['React', 'TypeScript'], state: 'pending' },
  { key: 'expired', email: 'kenji.sato@invited.devmentor.test', stackTags: ['AI agents'], state: 'expired' },
  { key: 'revoked', email: 'nina.berg@invited.devmentor.test', stackTags: ['TypeScript'], state: 'revoked' },
  { key: 'accepted-published', email: SEED_OPERATOR_EMAIL, stackTags: ['TypeScript', 'React'], state: 'accepted-published' },
  { key: 'accepted-not-published', email: SEED_MOCK_MENTOR_EMAIL, stackTags: ['TypeScript'], state: 'accepted-not-published' },
];

export function invitationTokenHash(fixture: Pick<InvitationFixture, 'key'>): string {
  return createHash('sha256').update(`operator-fixture-invitation-${fixture.key}`).digest('hex');
}

export function fixtureStart(start: Start, now: Date): Date {
  if ('minutesFromNow' in start) return new Date(now.getTime() + start.minutesFromNow * MINUTE);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return new Date(today + start.day * DAY + start.hourUtc * 60 * MINUTE);
}

/**
 * Everything the mock operator's screens need, in one command (`npm run db:seed:operator`):
 *
 * - **Mentor side** (`/mentor/*`): a published profile with both prices and two weeks of
 *   slots, sessions with the mock mentee in every state (upcoming, open now, answer owed,
 *   note awaiting approval, approved, declined twice, cancelled and refunded, expired),
 *   held, transferred and failed payouts, and read and unread notifications.
 * - **Operator side** (`/admin/*`): a batch of six invitations in every state, and the
 *   twice-declined session in the decline counts. Users and mentors come from `db:seed` and
 *   `db:seed:mentors`.
 *
 * **Never part of `npm run db:seed`**, for the same reason as `QaSessionSeeder`.
 *
 * **Re-runnable.** Bookings are found by fixture key and deleted with their dependants before
 * being recreated. Invitations are found by token hash, deleted and recreated in the batch
 * the previous run used (or a new batch numbered after the highest one). The profile is
 * upserted and its slots topped up, in the same way as the catalogue.
 */
export class OperatorWorkspaceSeeder extends Seeder {
  async run(em: EntityManager): Promise<void> {
    const operator = await em.findOne(User, { email: SEED_OPERATOR_EMAIL });
    const mentee = await em.findOne(User, { email: SEED_MENTEE_EMAIL });
    const mockMentor = await em.findOne(User, { email: SEED_MOCK_MENTOR_EMAIL });
    if (operator === null || mentee === null || mockMentor === null) {
      throw new Error(OPERATOR_WORKSPACE_PREREQUISITE);
    }
    const now = new Date();

    const o = OPERATOR_OFFER;
    const profile = await upsertPublishedOffer(
      em,
      operator,
      {
        headline: o.headline,
        bio: o.bio,
        yearsOfExperience: o.yearsOfExperience,
        slug: o.slug,
        publicWorkUrl: o.publicWorkUrl,
        stackTags: [...o.stackTags],
        price25Cents: o.price25Cents,
        price50Cents: o.price50Cents,
        lastPublishedAvailabilityAt: now,
      },
      catalogSlotInstants(OPERATOR_OFFER, now),
      now,
    );

    for (const fixture of OPERATOR_BOOKINGS) {
      const previous = await em.findOne(Booking, { stripeCheckoutSessionId: fixture.key });
      if (previous !== null) {
        // Children first: messages, notes and payouts reference the booking, and the booking
        // `restrict`s its slot. Notifications cascade from the booking in the database.
        await em.nativeDelete(SessionMessage, { booking: previous.id });
        await em.nativeDelete(SessionNote, { booking: previous.id });
        await em.nativeDelete(Payout, { booking: previous.id });
        await em.nativeDelete(Notification, { booking: previous.id });
        await em.nativeDelete(Booking, { id: previous.id });
        await em.nativeDelete(Slot, { id: previous.slot.id });
      }

      const startsAt = fixtureStart(fixture.start, now);
      const endsAt = new Date(startsAt.getTime() + fixture.lengthMinutes * MINUTE);
      const priceCents = fixture.lengthMinutes === 25 ? OPERATOR_OFFER.price25Cents : OPERATOR_OFFER.price50Cents;
      const platformFeeCents = Math.round((priceCents * FEE_PERCENT) / 100);
      const paid = fixture.status !== 'expired';
      const bookedAt = new Date(now.getTime() - 7 * DAY);

      const slot = em.create(Slot, { mentorProfile: profile, startsAt, removedAt: null });
      const booking = em.create(Booking, {
        slot,
        mentee,
        mentorProfile: profile,
        lengthMinutes: fixture.lengthMinutes,
        priceCents,
        currency: 'PLN',
        status: fixture.status,
        startsAt,
        endsAt,
        stripeCheckoutSessionId: fixture.key,
        ...(paid
          ? {
              bookedAt,
              paidAt: bookedAt,
              amountPaidCents: priceCents,
              feePercentApplied: FEE_PERCENT,
              platformFeeCents,
              mentorShareCents: priceCents - platformFeeCents,
              expiresAt: null,
            }
          : { bookedAt: null, paidAt: null, expiresAt: new Date(now.getTime() - 60 * MINUTE) }),
        ...(fixture.status === 'cancelled'
          ? {
              cancelledAt: new Date(now.getTime() - DAY),
              refundStatus: 'refunded' as const,
              stripeRefundId: `re_${fixture.key}`,
              refundedAmountCents: priceCents,
            }
          : {}),
        ...(fixture.answer === undefined
          ? {}
          : { writtenAnswer: fixture.answer, writtenAnswerAt: new Date(endsAt.getTime() + 20 * MINUTE) }),
      });

      (fixture.messages ?? []).forEach((message, index) => {
        em.create(SessionMessage, {
          booking,
          author: message.author === 'mentee' ? mentee : operator,
          body: message.body,
          createdAt: new Date(Math.min(startsAt.getTime(), now.getTime()) + (index + 1) * MINUTE),
        });
      });

      (fixture.notes ?? []).forEach((note, index) => {
        const sentAt = new Date(endsAt.getTime() + (40 + index * 60) * MINUTE);
        em.create(SessionNote, {
          booking,
          version: index + 1,
          body: note.body,
          status: note.status,
          declineComment: note.declineComment ?? null,
          sentAt,
          decidedAt: note.status === 'awaiting_approval' ? null : new Date(sentAt.getTime() + 10 * MINUTE),
        });
      });

      if (fixture.payout !== undefined) {
        em.create(Payout, {
          booking,
          mentorProfile: profile,
          amountCents: priceCents - platformFeeCents,
          status: fixture.payout,
          heldReason: fixture.payout === 'held' ? 'connect_onboarding_incomplete' : null,
          stripeTransferId: fixture.payout === 'transferred' ? `tr_${fixture.key}` : null,
        });
      }

      for (const notification of fixture.notifications ?? []) {
        em.create(Notification, {
          user: operator,
          booking,
          kind: notification.kind,
          readAt: notification.read ? now : null,
        });
      }
    }

    await this.seedInvitations(em, operator, mockMentor, now);
  }

  private async seedInvitations(
    em: EntityManager,
    operator: IUser,
    mockMentor: IUser,
    now: Date,
  ): Promise<void> {
    const hashes = OPERATOR_INVITATIONS.map(invitationTokenHash);
    const previous = await em.find(Invitation, { tokenHash: { $in: hashes } }, { limit: 1 });
    let batch;
    if (previous.length > 0) {
      batch = previous[0]!.batch;
      await em.nativeDelete(Invitation, { tokenHash: { $in: hashes } });
    } else {
      const [newest] = await em.find(InvitationBatch, {}, { orderBy: { number: 'desc' }, limit: 1 });
      batch = em.create(InvitationBatch, {
        number: newest === undefined ? 1 : newest.number + 1,
        openedBy: operator,
        resumedAt: null,
      });
    }

    for (const fixture of OPERATOR_INVITATIONS) {
      const acceptedBy = fixture.state === 'accepted-published'
        ? operator
        : fixture.state === 'accepted-not-published' ? mockMentor : null;
      // The operator accepted three days ago and is due in four, so its slots (created now)
      // fall inside the window. The mock mentor's window closed three days ago with no slot.
      const acceptedAt = fixture.state === 'accepted-published'
        ? new Date(now.getTime() - 3 * DAY)
        : fixture.state === 'accepted-not-published' ? new Date(now.getTime() - 10 * DAY) : null;
      const publishDueAt = acceptedAt === null ? null : new Date(acceptedAt.getTime() + 7 * DAY);
      em.create(Invitation, {
        email: fixture.email,
        tokenHash: invitationTokenHash(fixture),
        stackTags: [...fixture.stackTags],
        expiresAt: new Date(now.getTime() + (fixture.state === 'expired' ? -1 : 7) * DAY),
        acceptedAt,
        acceptedBy,
        publishDueAt,
        revokedAt: fixture.state === 'revoked' ? new Date(now.getTime() - DAY) : null,
        batch,
      });
    }
  }
}
