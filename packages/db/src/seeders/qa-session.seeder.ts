import type { EntityManager } from '@mikro-orm/core';
import { Seeder } from '@mikro-orm/seeder';
import { Booking } from '../entities/bookings/booking.entity';
import { MentorProfile } from '../entities/mentors/mentor-profile.entity';
import { SessionNote } from '../entities/notes/session-note.entity';
import { Dispute } from '../entities/disputes/dispute.entity';
import { Payout } from '../entities/payments/payout.entity';
import { SessionMessage } from '../entities/sessions/session-message.entity';
import { Slot } from '../entities/availability/slot.entity';
import { User } from '../entities/auth/user.entity';
import { SEED_MENTEE_EMAIL, SEED_MOCK_MENTOR_EMAIL } from './database.seeder';

/**
 * Why this seeder exists at all.
 *
 * A booking must start at least two hours ahead (`MIN_LEAD_MINUTES`), so **a session booked
 * by hand can never be open now**. Manual QA of #26 therefore cannot reach the open state —
 * or the ended one — through the product's own flow at any point today. Without these
 * fixtures, two of the three window states are unverifiable by a human.
 */

/**
 * The fixture key, and the reason it is this column.
 *
 * `bookings.stripe_checkout_session_id` is unique and nullable, so a value no payment
 * provider would ever issue identifies a row this seeder created and nothing else. That is
 * what makes re-running safe: the seeder deletes and recreates **only** rows carrying these
 * three keys, so it cannot touch a booking somebody made by hand on the same database.
 */
const FIXTURE_KEYS = {
  notStarted: 'qa-fixture-session-not-started',
  open: 'qa-fixture-session-open',
  /** Ended with **no** written answer: the owed state, for the mentee and the mentor (#27). */
  ended: 'qa-fixture-session-ended',
  /** Ended **with** a written answer: the posted state both parties read (#27). */
  endedAnswered: 'qa-fixture-session-answered',
  /** Answered, with a note the mentor sent and the mentee has not decided on (#28, #29). */
  noteAwaiting: 'qa-fixture-session-note-awaiting',
  /** Answered, with a note the mentee declined: the mentor's redraft is owed (#29). */
  noteDeclined: 'qa-fixture-session-note-declined',
} as const;

const MINUTE = 60_000;

interface Fixture {
  key: string;
  /** Minutes from now to the start. Negative means the session has already started. */
  startsInMinutes: number;
  lengthMinutes: 25 | 50;
  priceCents: number;
  /** Seeded exchange, `author: 'mentee' | 'mentor'`, oldest first. */
  messages: readonly { author: 'mentee' | 'mentor'; body: string }[];
  /** The mentor's written answer, posted twenty minutes after the session ended. */
  answer?: string;
  /** Version 1 of the session note, sent forty minutes after the session ended. */
  note?: { status: 'awaiting_approval' | 'declined'; body: string; declineComment?: string };
}

const ANSWER =
  'Validate once, at the boundary, and return a typed result.\n\n'
  + 'The parser owns the check, so callers receive either the value or a failure and never '
  + 're-check optional fields. Keep the failure case a separate type from the success case.';

/**
 * One fixture per window state, with the open one deliberately started 10 minutes ago rather
 * than exactly now: a session that starts at the instant of seeding is one clock-skew away
 * from still being `not_started` when the browser arrives.
 */
const FIXTURES: readonly Fixture[] = [
  { key: FIXTURE_KEYS.notStarted, startsInMinutes: 30, lengthMinutes: 25, priceCents: 12_000, messages: [] },
  {
    key: FIXTURE_KEYS.open,
    startsInMinutes: -10,
    lengthMinutes: 50,
    priceCents: 22_000,
    messages: [
      { author: 'mentee', body: 'My API result has optional data and error fields, and every caller checks both. Where should I start?' },
      { author: 'mentor', body: 'Make success and failure separate cases first. Can you paste the current type?' },
    ],
  },
  {
    key: FIXTURE_KEYS.ended,
    startsInMinutes: -120,
    lengthMinutes: 25,
    priceCents: 12_000,
    messages: [
      { author: 'mentee', body: 'Thanks — that settles where validation goes.' },
      { author: 'mentor', body: 'I will write the rest up as the answer.' },
    ],
  },
  {
    key: FIXTURE_KEYS.endedAnswered,
    startsInMinutes: -240,
    lengthMinutes: 25,
    priceCents: 12_000,
    messages: [
      { author: 'mentee', body: 'Should the parser or the caller own the validation?' },
      { author: 'mentor', body: 'The parser. I will put the reasoning in the written answer.' },
    ],
    answer: ANSWER,
  },
  {
    key: FIXTURE_KEYS.noteAwaiting,
    startsInMinutes: -360,
    lengthMinutes: 25,
    priceCents: 12_000,
    messages: [],
    answer: ANSWER,
    note: {
      status: 'awaiting_approval',
      body: 'Session on API result types. Agreed: one parser owns validation.\nFollow-up: replace the optional data and error fields with a discriminated union.',
    },
  },
  {
    key: FIXTURE_KEYS.noteDeclined,
    startsInMinutes: -480,
    lengthMinutes: 25,
    priceCents: 12_000,
    messages: [],
    answer: ANSWER,
    note: {
      status: 'declined',
      body: 'Session on API result types. We talked about validation.',
      declineComment: 'This is too vague. Name the follow-up we agreed on.',
    },
  },
];

export const QA_SESSION_SEEDER_PREREQUISITE =
  'Run `npm run db:seed` first: this fixture needs the seeded mock mentee and mock mentor.';

/**
 * Confirmed bookings for manual QA of the text session (#26), its written answer (#27) and the
 * session note (#28, #29), between the two personas a mock sign-in can reach: one before its
 * start, one open now, one ended with the answer still owed, one ended with the answer posted,
 * one with a note the mentor has sent for approval and one with a note the mentee declined.
 *
 * **The two note fixtures are the point of the last two.** Reaching `awaiting_approval` or
 * `declined` by hand means driving the whole flow — answer, draft, send, then decide as the
 * other party — so without them those two screens are effectively untestable by a human.
 *
 * **Never part of `npm run db:seed`.** Run it explicitly with `npm run db:seed:sessions`. The
 * default seed's empty sessions list is a state E03's screens and its integration tests
 * assert on, and quietly planting six bookings into every fresh database would change what
 * "a fresh install" means for every one of them.
 */
export class QaSessionSeeder extends Seeder {
  async run(em: EntityManager): Promise<void> {
    const mentee = await em.findOne(User, { email: SEED_MENTEE_EMAIL });
    const mentorUser = await em.findOne(User, { email: SEED_MOCK_MENTOR_EMAIL });
    const mentorProfile = mentorUser === null
      ? null
      : await em.findOne(MentorProfile, { user: mentorUser.id });
    if (mentee === null || mentorUser === null || mentorProfile === null) {
      throw new Error(QA_SESSION_SEEDER_PREREQUISITE);
    }

    const now = Date.now();

    for (const fixture of FIXTURES) {
      // Delete before create, by fixture key only. `session_messages` cascades from the
      // booking in the database, but the slot does not: a booking `restrict`s its slot, so
      // the slot has to go after it and explicitly, or the next run would leave one behind
      // and eventually collide with the active-slot unique index.
      const previous = await em.findOne(Booking, { stripeCheckoutSessionId: fixture.key });
      if (previous !== null) {
        const slotId = previous.slot.id;
        await em.nativeDelete(SessionMessage, { booking: previous.id });
        // A note `restrict`s its booking (it is the mentor's asset, never a side effect of a row
        // delete), so a fixture a tester has drafted a note on cannot go until the note does.
        // A dispute restricts its booking (E05-S03), like a note does.
        await em.nativeDelete(Dispute, { booking: previous.id });
        await em.nativeDelete(SessionNote, { booking: previous.id });
        // An ended fixture is exactly what a payout run selects, and a payout `restrict`s its
        // booking, so once payouts have run the booking cannot go before its payout does.
        // Notifications cascade from the booking and need no line of their own.
        await em.nativeDelete(Payout, { booking: previous.id });
        await em.nativeDelete(Booking, { id: previous.id });
        await em.nativeDelete(Slot, { id: slotId });
      }

      const startsAt = new Date(now + fixture.startsInMinutes * MINUTE);
      const slot = em.create(Slot, { mentorProfile, startsAt, removedAt: null });
      const booking = em.create(Booking, {
        slot,
        mentee,
        mentorProfile,
        lengthMinutes: fixture.lengthMinutes,
        priceCents: fixture.priceCents,
        currency: 'PLN',
        status: 'confirmed',
        startsAt,
        endsAt: new Date(startsAt.getTime() + fixture.lengthMinutes * MINUTE),
        // A confirmed booking carries the payment facts it was confirmed by, so the fixture
        // looks like one the webhook produced rather than a row with a status typed onto it.
        bookedAt: new Date(now),
        stripeCheckoutSessionId: fixture.key,
        paidAt: new Date(now),
        amountPaidCents: fixture.priceCents,
        expiresAt: null,
        ...(fixture.answer === undefined
          ? {}
          : {
              writtenAnswer: fixture.answer,
              writtenAnswerAt: new Date(
                startsAt.getTime() + (fixture.lengthMinutes + 20) * MINUTE,
              ),
            }),
      });

      if (fixture.note !== undefined) {
        const sentAt = new Date(startsAt.getTime() + (fixture.lengthMinutes + 40) * MINUTE);
        const declined = fixture.note.status === 'declined';
        em.create(SessionNote, {
          booking,
          version: 1,
          body: fixture.note.body,
          status: fixture.note.status,
          declineComment: declined ? fixture.note.declineComment : null,
          sentAt,
          decidedAt: declined ? new Date(sentAt.getTime() + 10 * MINUTE) : null,
        });
      }

      fixture.messages.forEach((message, index) => {
        em.create(SessionMessage, {
          booking,
          author: message.author === 'mentee' ? mentee : mentorUser,
          body: message.body,
          // Spread through the first minutes of the session so the transcript has an order
          // that does not depend on insertion timing.
          createdAt: new Date(startsAt.getTime() + (index + 1) * MINUTE),
        });
      });
    }
  }
}
