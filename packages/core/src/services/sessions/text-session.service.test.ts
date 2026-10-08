import { describe, expect, it, vi } from 'vitest';
import {
  Booking,
  LockMode,
  MAX_MESSAGE_LENGTH,
  SessionMessage,
  SessionNote,
  type EntityManager,
  type IBooking,
  type IMentorProfile,
  type ISessionMessage,
  type IUser,
} from '@devmentor/db';
import type { EventBus } from '../../events/event-bus';
import type { Session } from '../../http/auth';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../../http/errors';
import {
  MAX_SESSION_MESSAGES,
  SESSION_ANSWER_FROZEN_MESSAGE,
  SESSION_ENDED_MESSAGE,
  SESSION_FULL_MESSAGE,
  SESSION_MENTOR_ONLY_ANSWER_MESSAGE,
  SESSION_NOT_A_PARTY_MESSAGE,
  SESSION_NOT_FOUND_MESSAGE,
  SESSION_NOT_STARTED_MESSAGE,
  TextSessionService,
  sessionWindow,
} from './text-session.service';

const MENTEE_ID = '10000000-0000-4000-8000-000000000001';
const MENTOR_USER_ID = '20000000-0000-4000-8000-000000000002';
const STRANGER_ID = '90000000-0000-4000-8000-000000000009';
const BOOKING_ID = '50000000-0000-4000-8000-000000000001';

const STARTS_AT = new Date('2026-09-14T16:00:00.000Z');
/** 16:00 + 50 minutes. */
const ENDS_AT = new Date('2026-09-14T16:50:00.000Z');
const DURING = new Date('2026-09-14T16:20:00.000Z');
const BEFORE = new Date('2026-09-14T15:59:59.999Z');

function booking(overrides: Partial<IBooking> = {}): IBooking {
  return {
    id: BOOKING_ID,
    status: 'confirmed',
    startsAt: STARTS_AT,
    lengthMinutes: 50,
    mentee: { id: MENTEE_ID, displayName: 'Jamie Chen' } as IUser,
    mentorProfile: {
      user: { id: MENTOR_USER_ID, displayName: 'Alex Laurent' } as IUser,
    } as IMentorProfile,
    ...overrides,
  } as IBooking;
}

function storedMessage(overrides: Partial<ISessionMessage> = {}): ISessionMessage {
  return {
    id: 'm1',
    author: { id: MENTEE_ID, displayName: 'Jamie Chen' } as IUser,
    body: 'Where should I validate it?',
    createdAt: new Date('2026-09-14T16:01:00.000Z'),
    ...overrides,
  } as ISessionMessage;
}

function makeHarness({
  session = { userId: MENTEE_ID, roles: ['mentee'] } as Session,
  stored = booking(),
  messages = [storedMessage()],
  now = DURING,
  count = 0,
  note = null,
  row = undefined,
}: {
  session?: Session | null | Promise<Session | null>;
  stored?: IBooking | null;
  messages?: ISessionMessage[];
  now?: Date;
  count?: number;
  /** The newest note of the booking as the locked re-read sees it. */
  note?: { status: string } | null;
  /** The booking as the locked re-read (the second read) sees it; defaults to `stored`. */
  row?: IBooking | null;
} = {}) {
  let created: Record<string, unknown> | null = null;
  let bookingReads = 0;
  const em = {
    findOne: vi.fn(async (entity: unknown) => {
      if (entity === SessionNote) return note;
      // The first booking read is `party()`'s; every later one is the locked re-read.
      bookingReads += entity === Booking ? 1 : 0;
      return bookingReads > 1 && row !== undefined ? row : stored;
    }),
    transactional: vi.fn(async (work: (tx: unknown) => Promise<unknown>) => work(em)),
    find: vi.fn(async () => messages),
    count: vi.fn(async () => count),
    create: vi.fn((_entity: unknown, data: Record<string, unknown>) => {
      created = { id: 'created-message', createdAt: now, ...data };
      return created;
    }),
    persist: vi.fn(),
    flush: vi.fn(async () => undefined),
  };
  const eventBus = { emit: vi.fn(async () => undefined) };
  const service = new TextSessionService({
    em: em as unknown as EntityManager,
    clock: { now: () => now },
    eventBus: eventBus as unknown as EventBus,
    session: session instanceof Promise ? session : Promise.resolve(session),
  });
  return { service, em, eventBus, get created() { return created; } };
}

describe('sessionWindow', () => {
  it.each([
    { at: BEFORE, state: 'not_started' },
    { at: STARTS_AT, state: 'open' },
    { at: DURING, state: 'open' },
    { at: new Date(ENDS_AT.getTime() - 1), state: 'open' },
    { at: ENDS_AT, state: 'ended' },
    { at: new Date(ENDS_AT.getTime() + 60_000), state: 'ended' },
  ])('is $state at $at', ({ at, state }) => {
    expect(sessionWindow(booking(), at).state).toBe(state);
  });

  it('ends a 25-minute session 25 minutes after it starts', () => {
    const short = booking({ lengthMinutes: 25 });

    expect(sessionWindow(short, STARTS_AT).endsAt).toBe('2026-09-14T16:25:00.000Z');
    expect(sessionWindow(short, new Date('2026-09-14T16:25:00.000Z')).state).toBe('ended');
    expect(sessionWindow(short, new Date('2026-09-14T16:24:59.999Z')).state).toBe('open');
  });

  it('reports both instants so the browser never computes the window itself', () => {
    expect(sessionWindow(booking(), DURING)).toEqual({
      state: 'open',
      startsAt: '2026-09-14T16:00:00.000Z',
      endsAt: '2026-09-14T16:50:00.000Z',
    });
  });
});

describe('TextSessionService.getForParty', () => {
  it('gives the mentee the transcript, the counterpart and their own id', async () => {
    const { service } = makeHarness();

    await expect(service.getForParty(BOOKING_ID)).resolves.toEqual({
      bookingId: BOOKING_ID,
      viewerUserId: MENTEE_ID,
      counterpartName: 'Alex Laurent',
      lengthMinutes: 50,
      window: {
        state: 'open',
        startsAt: '2026-09-14T16:00:00.000Z',
        endsAt: '2026-09-14T16:50:00.000Z',
      },
      messages: [
        {
          id: 'm1',
          authorId: MENTEE_ID,
          authorName: 'Jamie Chen',
          body: 'Where should I validate it?',
          createdAt: '2026-09-14T16:01:00.000Z',
        },
      ],
      maxMessageLength: MAX_MESSAGE_LENGTH,
      answer: null,
      answerOwed: false,
      viewerRole: 'mentee',
    });
  });

  it('reports the mentor as the viewer role when the mentor is reading', async () => {
    const { service } = makeHarness({
      session: { userId: MENTOR_USER_ID, roles: ['mentor'] } as Session,
    });

    await expect(service.getForParty(BOOKING_ID)).resolves.toMatchObject({ viewerRole: 'mentor' });
  });

  it('owes no answer while the window is open or has not started', async () => {
    for (const now of [BEFORE, DURING]) {
      const { service } = makeHarness({ now });

      await expect(service.getForParty(BOOKING_ID)).resolves.toMatchObject({
        answer: null,
        answerOwed: false,
      });
    }
  });

  it('owes the answer once the window has ended and none was posted', async () => {
    const { service } = makeHarness({ now: ENDS_AT });

    await expect(service.getForParty(BOOKING_ID)).resolves.toMatchObject({
      answer: null,
      answerOwed: true,
    });
  });

  it('shows a posted answer to both parties, and no longer owes it', async () => {
    const answered = booking({
      writtenAnswer: 'Validate at the boundary.',
      writtenAnswerAt: new Date('2026-09-14T17:00:00.000Z'),
    });
    for (const userId of [MENTEE_ID, MENTOR_USER_ID]) {
      const { service } = makeHarness({
        session: { userId, roles: [] } as unknown as Session,
        stored: answered,
        now: ENDS_AT,
      });

      await expect(service.getForParty(BOOKING_ID)).resolves.toMatchObject({
        answer: { body: 'Validate at the boundary.', postedAt: '2026-09-14T17:00:00.000Z' },
        answerOwed: false,
      });
    }
  });

  it('treats an answer with no posting instant as not posted', async () => {
    const { service } = makeHarness({
      stored: booking({ writtenAnswer: 'orphan', writtenAnswerAt: null }),
      now: ENDS_AT,
    });

    await expect(service.getForParty(BOOKING_ID)).resolves.toMatchObject({
      answer: null,
      answerOwed: true,
    });
  });

  it('names the mentee as the counterpart when the mentor is reading', async () => {
    const { service } = makeHarness({
      session: { userId: MENTOR_USER_ID, roles: ['mentor'] } as Session,
    });

    const view = await service.getForParty(BOOKING_ID);

    expect(view.counterpartName).toBe('Jamie Chen');
    expect(view.viewerUserId).toBe(MENTOR_USER_ID);
  });

  it('reads the newest messages with a stable tiebreaker, capped, and shows them oldest first', async () => {
    const older = storedMessage({ id: 'm1', createdAt: new Date('2026-09-14T16:01:00.000Z') });
    const newer = storedMessage({ id: 'm2', createdAt: new Date('2026-09-14T16:02:00.000Z') });
    // The database answers newest first, as the query asks.
    const { service, em } = makeHarness({ messages: [newer, older] });

    const view = await service.getForParty(BOOKING_ID);

    expect(em.find).toHaveBeenCalledWith(
      SessionMessage,
      { booking: BOOKING_ID },
      {
        populate: ['author'],
        orderBy: { createdAt: 'desc', id: 'desc' },
        limit: MAX_SESSION_MESSAGES,
      },
    );
    // An overshoot past the bound drops the oldest line, never the one just accepted.
    expect(view.messages.map((message) => message.id)).toEqual(['m1', 'm2']);
  });

  it('returns an empty transcript rather than nothing when no one has written yet', async () => {
    const { service } = makeHarness({ messages: [] });

    await expect(service.getForParty(BOOKING_ID)).resolves.toMatchObject({ messages: [] });
  });

  it('refuses a caller with no session', async () => {
    const { service, em } = makeHarness({ session: null });

    await expect(service.getForParty(BOOKING_ID)).rejects.toBeInstanceOf(UnauthorizedError);
    expect(em.findOne).not.toHaveBeenCalled();
  });

  it('refuses a user who is neither party, and says why without leaking the session', async () => {
    const { service, em } = makeHarness({
      session: { userId: STRANGER_ID, roles: ['mentee', 'mentor', 'operator'] } as Session,
    });

    await expect(service.getForParty(BOOKING_ID)).rejects.toMatchObject({
      code: 'forbidden',
      message: SESSION_NOT_A_PARTY_MESSAGE,
    });
    await expect(service.getForParty(BOOKING_ID)).rejects.toBeInstanceOf(ForbiddenError);
    expect(em.find).not.toHaveBeenCalled();
  });

  it('does not exist for a booking id nobody has', async () => {
    const { service } = makeHarness({ stored: null });

    await expect(service.getForParty(BOOKING_ID)).rejects.toMatchObject({
      code: 'not_found',
      message: SESSION_NOT_FOUND_MESSAGE,
    });
  });

  it.each(['pending', 'expired', 'cancelled'] as const)(
    'does not exist while the booking is %s',
    async (status) => {
      const { service } = makeHarness({ stored: booking({ status }) });

      await expect(service.getForParty(BOOKING_ID)).rejects.toBeInstanceOf(NotFoundError);
    },
  );
});

describe('TextSessionService.postMessage', () => {
  it('stores a message from a party while the window is open', async () => {
    const harness = makeHarness();

    const posted = await harness.service.postMessage(BOOKING_ID, { body: 'That helps.' });

    expect(posted).toEqual({
      id: 'created-message',
      authorId: MENTEE_ID,
      authorName: 'Jamie Chen',
      body: 'That helps.',
      createdAt: DURING.toISOString(),
    });
    expect(harness.em.persist).toHaveBeenCalledOnce();
    expect(harness.em.flush).toHaveBeenCalledOnce();
  });

  it('attributes the message to the loaded party, so it carries a name', async () => {
    const harness = makeHarness({
      session: { userId: MENTOR_USER_ID, roles: ['mentor'] } as Session,
    });

    const posted = await harness.service.postMessage(BOOKING_ID, { body: 'Paste the type.' });

    expect(posted.authorId).toBe(MENTOR_USER_ID);
    expect(posted.authorName).toBe('Alex Laurent');
  });

  it('refuses a post before the session starts, and stores nothing', async () => {
    const harness = makeHarness({ now: BEFORE });

    await expect(harness.service.postMessage(BOOKING_ID, { body: 'Early' })).rejects.toMatchObject({
      code: 'conflict',
      message: SESSION_NOT_STARTED_MESSAGE,
    });
    expect(harness.em.persist).not.toHaveBeenCalled();
    expect(harness.em.flush).not.toHaveBeenCalled();
  });

  it('refuses a post after the session ended and points at the written answer', async () => {
    const harness = makeHarness({ now: ENDS_AT });

    await expect(harness.service.postMessage(BOOKING_ID, { body: 'Late' })).rejects.toMatchObject({
      code: 'conflict',
      message: SESSION_ENDED_MESSAGE,
    });
    await expect(harness.service.postMessage(BOOKING_ID, { body: 'Late' }))
      .rejects.toBeInstanceOf(ConflictError);
    expect(harness.em.persist).not.toHaveBeenCalled();
  });

  it('refuses a post once the session holds its message limit', async () => {
    const harness = makeHarness({ count: MAX_SESSION_MESSAGES });

    await expect(harness.service.postMessage(BOOKING_ID, { body: 'One more' })).rejects.toMatchObject({
      code: 'conflict',
      message: SESSION_FULL_MESSAGE,
    });
    expect(harness.em.persist).not.toHaveBeenCalled();
  });

  it('accepts the message that reaches the limit but not the one after it', async () => {
    const harness = makeHarness({ count: MAX_SESSION_MESSAGES - 1 });

    await expect(harness.service.postMessage(BOOKING_ID, { body: 'The last one' }))
      .resolves.toMatchObject({ body: 'The last one' });
  });

  it('refuses a user who is neither party before reading the clock', async () => {
    const harness = makeHarness({
      session: { userId: STRANGER_ID, roles: ['operator'] } as Session,
    });

    await expect(harness.service.postMessage(BOOKING_ID, { body: 'Let me in' }))
      .rejects.toBeInstanceOf(ForbiddenError);
    expect(harness.em.count).not.toHaveBeenCalled();
  });

  it('refuses a post to a booking that is not confirmed', async () => {
    const harness = makeHarness({ stored: booking({ status: 'cancelled' }) });

    await expect(harness.service.postMessage(BOOKING_ID, { body: 'Hello' }))
      .rejects.toBeInstanceOf(NotFoundError);
  });

  it('surfaces a failed session lookup without an unhandled rejection', async () => {
    const failure = new Error('session lookup failed');
    const harness = makeHarness({ session: Promise.reject(failure) });

    // The constructor attaches its own catch, so the rejection cannot crash the process
    // before a caller awaits it; the caller still gets the original failure.
    await expect(harness.service.postMessage(BOOKING_ID, { body: 'Hello' })).rejects.toBe(failure);
  });

  it('refuses a post with no session at all', async () => {
    const harness = makeHarness({ session: null });

    await expect(harness.service.postMessage(BOOKING_ID, { body: 'Hello' }))
      .rejects.toBeInstanceOf(UnauthorizedError);
  });
});

describe('TextSessionService.postAnswer', () => {
  const mentor = { userId: MENTOR_USER_ID, roles: ['mentor'] } as Session;

  it('posts the first answer and stamps when it arrived', async () => {
    const stored = booking({ writtenAnswer: null, writtenAnswerAt: null });
    const harness = makeHarness({ session: mentor, stored, now: ENDS_AT });

    await expect(harness.service.postAnswer(BOOKING_ID, { body: 'Use a transaction.' })).resolves
      .toEqual({ body: 'Use a transaction.', postedAt: ENDS_AT.toISOString() });
    expect(stored.writtenAnswer).toBe('Use a transaction.');
    expect(stored.writtenAnswerAt).toEqual(ENDS_AT);
    expect(harness.em.flush).toHaveBeenCalledOnce();
  });

  it('announces the first posting only after it is stored, with no answer text', async () => {
    const stored = booking({
      mentorProfile: {
        id: 'profile-1',
        user: { id: MENTOR_USER_ID, displayName: 'Alex Laurent' },
      } as IMentorProfile,
    });
    const harness = makeHarness({ session: mentor, stored, now: ENDS_AT });
    harness.em.flush.mockImplementation(async () => {
      expect(harness.eventBus.emit).not.toHaveBeenCalled();
    });

    await harness.service.postAnswer(BOOKING_ID, { body: 'Private words.' });

    expect(harness.eventBus.emit).toHaveBeenCalledExactlyOnceWith('sessions.answer.posted', {
      bookingId: BOOKING_ID,
      mentorProfileId: 'profile-1',
      menteeId: MENTEE_ID,
      postedAt: ENDS_AT.toISOString(),
    });
  });

  it('announces nothing when the answer is replaced, or when the post is refused', async () => {
    const replaced = makeHarness({
      session: mentor,
      stored: booking({ writtenAnswer: 'Old.', writtenAnswerAt: STARTS_AT }),
      now: ENDS_AT,
    });
    await replaced.service.postAnswer(BOOKING_ID, { body: 'New.' });
    const early = makeHarness({ session: mentor, now: BEFORE });
    await early.service.postAnswer(BOOKING_ID, { body: 'Early.' }).catch(() => undefined);

    expect(replaced.eventBus.emit).not.toHaveBeenCalled();
    expect(early.eventBus.emit).not.toHaveBeenCalled();
  });

  it('may answer while the session is still open', async () => {
    const stored = booking();
    const harness = makeHarness({ session: mentor, stored, now: DURING });

    await expect(harness.service.postAnswer(BOOKING_ID, { body: 'Early answer.' }))
      .resolves.toMatchObject({ postedAt: DURING.toISOString() });
  });

  it('replaces the answer but keeps the instant of the first posting', async () => {
    const first = new Date('2026-09-14T17:00:00.000Z');
    const stored = booking({ writtenAnswer: 'Old.', writtenAnswerAt: first });
    const harness = makeHarness({ session: mentor, stored, now: ENDS_AT });

    await expect(harness.service.postAnswer(BOOKING_ID, { body: 'New.' })).resolves
      .toEqual({ body: 'New.', postedAt: first.toISOString() });
    expect(stored.writtenAnswer).toBe('New.');
    expect(stored.writtenAnswerAt).toBe(first);
  });

  it('refuses the mentee, who is a party but not the mentor', async () => {
    const stored = booking();
    const harness = makeHarness({ stored });

    await expect(harness.service.postAnswer(BOOKING_ID, { body: 'Mine now.' }))
      .rejects.toMatchObject({ code: 'forbidden', message: SESSION_MENTOR_ONLY_ANSWER_MESSAGE });
    expect(harness.em.flush).not.toHaveBeenCalled();
    expect(stored.writtenAnswer).toBeUndefined();
  });

  it('refuses the mentor of a different session, operators included', async () => {
    const harness = makeHarness({
      session: { userId: STRANGER_ID, roles: ['mentor', 'operator'] } as Session,
    });

    await expect(harness.service.postAnswer(BOOKING_ID, { body: 'Not mine.' }))
      .rejects.toMatchObject({ code: 'forbidden', message: SESSION_NOT_A_PARTY_MESSAGE });
    expect(harness.em.flush).not.toHaveBeenCalled();
  });

  it('refuses an answer before the session starts', async () => {
    const stored = booking();
    const harness = makeHarness({ session: mentor, stored, now: BEFORE });

    await expect(harness.service.postAnswer(BOOKING_ID, { body: 'Too early.' })).rejects
      .toMatchObject({ code: 'conflict', message: SESSION_NOT_STARTED_MESSAGE });
    expect(harness.em.flush).not.toHaveBeenCalled();
    expect(stored.writtenAnswer).toBeUndefined();
  });

  it('freezes the answer once a note about it is approved, and says why', async () => {
    const stored = booking({ writtenAnswer: 'Old.', writtenAnswerAt: STARTS_AT });
    const harness = makeHarness({ session: mentor, stored, now: ENDS_AT, note: { status: 'approved' } });

    await expect(harness.service.postAnswer(BOOKING_ID, { body: 'New.' })).rejects.toMatchObject({
      code: 'conflict',
      message: SESSION_ANSWER_FROZEN_MESSAGE,
    });
    expect(harness.em.flush).not.toHaveBeenCalled();
    expect(stored.writtenAnswer).toBe('Old.');
    expect(harness.eventBus.emit).not.toHaveBeenCalled();
  });

  it('decides the freeze inside one transaction, under row locks on the booking and its newest note', async () => {
    const harness = makeHarness({ session: mentor, now: ENDS_AT, note: { status: 'awaiting_approval' } });

    await harness.service.postAnswer(BOOKING_ID, { body: 'New.' });

    expect(harness.em.transactional).toHaveBeenCalledTimes(1);
    expect(harness.em.findOne).toHaveBeenCalledWith(Booking, BOOKING_ID, {
      lockMode: LockMode.PESSIMISTIC_WRITE,
    });
    expect(harness.em.findOne).toHaveBeenCalledWith(
      SessionNote,
      { booking: BOOKING_ID },
      { orderBy: { version: 'desc' }, lockMode: LockMode.PESSIMISTIC_WRITE },
    );
  });

  it('answers 404 when the locked re-read no longer finds the booking', async () => {
    const harness = makeHarness({ session: mentor, now: ENDS_AT, row: null });

    await expect(harness.service.postAnswer(BOOKING_ID, { body: 'New.' })).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect(harness.em.flush).not.toHaveBeenCalled();
    expect(harness.eventBus.emit).not.toHaveBeenCalled();
  });

  it('does not exist for a booking that is not confirmed, and needs a session', async () => {
    await expect(
      makeHarness({ session: mentor, stored: booking({ status: 'cancelled' }) })
        .service.postAnswer(BOOKING_ID, { body: 'x' }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      makeHarness({ session: null }).service.postAnswer(BOOKING_ID, { body: 'x' }),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });
});

describe('TextSessionService.getForOperator (E05-S03 scoping exception)', () => {
  const OPERATOR: Session = { userId: 'operator-1', roles: ['operator'] };

  it('is operator-only', async () => {
    await expect(makeHarness({ session: null }).service.getForOperator(BOOKING_ID)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
    // A party of the session is still not the operator.
    await expect(makeHarness().service.getForOperator(BOOKING_ID)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('refuses a booking that does not exist or was never disputed: no general transcript browser', async () => {
    await expect(
      makeHarness({ session: OPERATOR, stored: null }).service.getForOperator(BOOKING_ID),
    ).rejects.toThrow(SESSION_NOT_FOUND_MESSAGE);
    const undisputed = makeHarness({ session: OPERATOR, count: 0 });
    await expect(undisputed.service.getForOperator(BOOKING_ID)).rejects.toBeInstanceOf(NotFoundError);
    expect(undisputed.em.find).not.toHaveBeenCalled();
  });

  it('returns both parties by name, the whole transcript in order, and the answer', async () => {
    const h = makeHarness({
      session: OPERATOR,
      count: 1,
      stored: booking({ writtenAnswer: 'Validate at the edge.', writtenAnswerAt: ENDS_AT }),
      now: new Date('2026-09-15T10:00:00.000Z'),
    });

    await expect(h.service.getForOperator(BOOKING_ID)).resolves.toEqual({
      bookingId: BOOKING_ID,
      menteeName: 'Jamie Chen',
      mentorName: 'Alex Laurent',
      lengthMinutes: 50,
      window: { state: 'ended', startsAt: STARTS_AT.toISOString(), endsAt: ENDS_AT.toISOString() },
      messages: [
        {
          id: 'm1',
          authorId: MENTEE_ID,
          authorName: 'Jamie Chen',
          body: 'Where should I validate it?',
          createdAt: '2026-09-14T16:01:00.000Z',
        },
      ],
      answer: { body: 'Validate at the edge.', postedAt: ENDS_AT.toISOString() },
    });
    expect(h.em.find).toHaveBeenCalledWith(
      SessionMessage,
      { booking: BOOKING_ID },
      { populate: ['author'], orderBy: { createdAt: 'asc', id: 'asc' } },
    );
  });
});
