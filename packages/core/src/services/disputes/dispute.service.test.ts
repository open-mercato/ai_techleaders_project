import { describe, expect, it, vi } from 'vitest';
import {
  Booking,
  Dispute,
  LockMode,
  UniqueConstraintViolationException,
  User,
  type EntityManager,
  type IBooking,
  type IDispute,
  type IMentorProfile,
  type IUser,
} from '@devmentor/db';
import type { EventBus } from '../../events/event-bus';
import type { Session } from '../../http/auth';
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from '../../http/errors';
import { MockPaymentGateway } from '../payments/adapters/mock-payment-gateway';
import type { OperatorTranscriptDto } from '../sessions/text-session.service';
import {
  DISPUTE_ALREADY_OPEN_MESSAGE,
  DISPUTE_ALREADY_RESOLVED_MESSAGE,
  DISPUTE_NOT_A_PARTY_MESSAGE,
  DISPUTE_NOT_CONFIRMED_MESSAGE,
  DISPUTE_NOT_FOUND_MESSAGE,
  DISPUTE_NOT_STARTED_MESSAGE,
  DISPUTE_SESSION_NOT_FOUND_MESSAGE,
  DisputeService,
} from './dispute.service';

const MENTEE: IUser = { id: 'mentee-1', displayName: 'Jamie Chen' } as IUser;
const MENTOR: IUser = { id: 'mentor-1', displayName: 'Alex Laurent' } as IUser;
const OPERATOR_USER: IUser = { id: 'operator-1', displayName: 'Founder A' } as IUser;
const BOOKING_ID = '50000000-0000-4000-8000-000000000001';
const STARTS_AT = new Date('2026-10-08T10:00:00.000Z');
const AFTER_START = new Date('2026-10-08T10:30:00.000Z');
const RAISED_AT = new Date('2026-10-08T11:00:00.000Z');

const asMentee: Session = { userId: MENTEE.id, roles: ['mentee'] };
const asMentor: Session = { userId: MENTOR.id, roles: ['mentor'] };
const asOperator: Session = { userId: OPERATOR_USER.id, roles: ['operator'] };
const asStranger: Session = { userId: 'stranger', roles: ['mentee'] };

const TRANSCRIPT = { bookingId: BOOKING_ID, messages: [] } as unknown as OperatorTranscriptDto;

function booking(overrides: Partial<IBooking> = {}): IBooking {
  return {
    id: BOOKING_ID,
    status: 'confirmed',
    startsAt: STARTS_AT,
    mentee: MENTEE,
    mentorProfile: { user: MENTOR } as IMentorProfile,
    ...overrides,
  } as IBooking;
}

function dispute(overrides: Partial<IDispute> = {}): IDispute {
  return {
    id: 'dispute-1',
    booking: booking(),
    raisedBy: MENTEE,
    reason: 'The mentor did not answer the question I booked for.',
    status: 'open',
    outcome: null,
    outcomeNote: null,
    resolvedBy: null,
    resolvedAt: null,
    createdAt: RAISED_AT,
    updatedAt: RAISED_AT,
    ...overrides,
  } as IDispute;
}

function uniqueViolation(constraint?: string): UniqueConstraintViolationException {
  const error = Object.create(UniqueConstraintViolationException.prototype) as
    UniqueConstraintViolationException & { constraint?: string };
  if (constraint !== undefined) error.constraint = constraint;
  return error;
}

function harness({
  session = asMentee,
  stored = booking() as IBooking | null,
  disputes = [] as IDispute[],
  operator = OPERATOR_USER as IUser | null,
}: {
  session?: Session | null;
  stored?: IBooking | null;
  disputes?: IDispute[];
  operator?: IUser | null;
} = {}) {
  const em = {
    findOne: vi.fn(async (entity: unknown, where: { id: string }) => {
      if (entity === Booking) return stored;
      if (entity === User) return operator;
      if (entity === Dispute) return disputes.find((row) => row.id === where.id) ?? null;
      throw new Error('unexpected findOne');
    }),
    find: vi.fn(async (_entity: unknown, where: { id?: { $ne: string } }) =>
      where.id === undefined ? disputes : disputes.filter((row) => row.id !== where.id!.$ne),
    ),
    create: vi.fn((_entity: unknown, data: Record<string, unknown>) => ({
      id: 'created-dispute',
      createdAt: RAISED_AT,
      outcome: null,
      outcomeNote: null,
      resolvedAt: null,
      ...data,
    })),
    persist: vi.fn(),
    flush: vi.fn().mockResolvedValue(undefined),
    transactional: vi.fn(async (run: (tx: unknown) => unknown) => run(em)),
  };
  const eventBus = { emit: vi.fn().mockResolvedValue(undefined) };
  const textSessionService = { getForOperator: vi.fn().mockResolvedValue(TRANSCRIPT) };
  const service = new DisputeService({
    em: em as unknown as EntityManager,
    clock: { now: () => AFTER_START },
    eventBus: eventBus as unknown as EventBus,
    textSessionService,
    session: Promise.resolve(session),
  });
  return { service, em, eventBus, textSessionService };
}

const raise = { bookingId: BOOKING_ID, reason: 'The mentor did not answer the question I booked for.' };
const resolution = { outcome: 'manual_refund' as const, outcomeNote: 'Refunded in Stripe by hand.' };

describe('DisputeService.raise', () => {
  it('lets the mentee of a started, confirmed session raise one', async () => {
    const { service, em } = harness();
    await expect(service.raise(raise, AFTER_START)).resolves.toEqual({
      id: 'created-dispute',
      bookingId: BOOKING_ID,
      status: 'open',
      reason: raise.reason,
      raisedAt: RAISED_AT.toISOString(),
      raisedBy: 'mentee',
      outcome: null,
      outcomeNote: null,
      resolvedAt: null,
    });
    expect(em.create).toHaveBeenCalledWith(Dispute, {
      booking: expect.objectContaining({ id: BOOKING_ID }),
      raisedBy: MENTEE,
      reason: raise.reason,
      status: 'open',
    });
    expect(em.flush).toHaveBeenCalledOnce();
  });

  it('lets the mentor raise one too, from the moment the session starts (clock by default)', async () => {
    const { service } = harness({ session: asMentor, stored: booking({ startsAt: AFTER_START }) });
    await expect(service.raise(raise)).resolves.toMatchObject({ raisedBy: 'mentor' });
  });

  it('refuses a stranger before saying anything about the session state', async () => {
    const { service, em } = harness({ session: asStranger, stored: booking({ status: 'cancelled' }) });
    await expect(service.raise(raise, AFTER_START)).rejects.toThrow(DISPUTE_NOT_A_PARTY_MESSAGE);
    await expect(service.raise(raise, AFTER_START)).rejects.toBeInstanceOf(ForbiddenError);
    expect(em.create).not.toHaveBeenCalled();
  });

  it('requires a signed-in caller and an existing session', async () => {
    await expect(harness({ session: null }).service.raise(raise)).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(harness({ stored: null }).service.raise(raise)).rejects.toThrow(
      DISPUTE_SESSION_NOT_FOUND_MESSAGE,
    );
  });

  it.each(['cancelled', 'pending', 'expired'] as const)('refuses a %s booking with a 409', async (status) => {
    const { service } = harness({ stored: booking({ status }) });
    const error = await service.raise(raise, AFTER_START).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ConflictError);
    expect((error as Error).message).toBe(DISPUTE_NOT_CONFIRMED_MESSAGE);
  });

  it('refuses a session that has not started, and accepts one at its exact start', async () => {
    const early = harness();
    await expect(early.service.raise(raise, new Date(STARTS_AT.getTime() - 1))).rejects.toThrow(
      DISPUTE_NOT_STARTED_MESSAGE,
    );
    await expect(harness().service.raise(raise, STARTS_AT)).resolves.toMatchObject({ status: 'open' });
  });

  it('turns the open-dispute race into the same 409 and rethrows anything else', async () => {
    const raced = harness();
    raced.em.flush.mockRejectedValueOnce(uniqueViolation('disputes_open_booking_unique'));
    await expect(raced.service.raise(raise, AFTER_START)).rejects.toThrow(DISPUTE_ALREADY_OPEN_MESSAGE);

    const other = harness();
    other.em.flush.mockRejectedValueOnce(uniqueViolation('some_other_unique'));
    await expect(other.service.raise(raise, AFTER_START)).rejects.toBeInstanceOf(
      UniqueConstraintViolationException,
    );
    other.em.flush.mockRejectedValueOnce(uniqueViolation());
    await expect(other.service.raise(raise, AFTER_START)).rejects.toBeInstanceOf(
      UniqueConstraintViolationException,
    );
    other.em.flush.mockRejectedValueOnce(new Error('database down'));
    await expect(other.service.raise(raise, AFTER_START)).rejects.toThrow('database down');
  });
});

describe('DisputeService.forBooking', () => {
  it('shows either party the latest dispute with its outcome once resolved', async () => {
    const resolved = dispute({
      status: 'resolved',
      outcome: 'no_refund',
      outcomeNote: 'The answer covered the question.',
      resolvedAt: AFTER_START,
      raisedBy: 'mentor-1' as unknown as IUser,
    });
    const { service, em } = harness({ session: asMentor, disputes: [resolved] });
    await expect(service.forBooking(BOOKING_ID)).resolves.toMatchObject({
      status: 'resolved',
      raisedBy: 'mentor',
      outcome: 'no_refund',
      outcomeNote: 'The answer covered the question.',
      resolvedAt: AFTER_START.toISOString(),
    });
    expect(em.find).toHaveBeenCalledWith(
      Dispute,
      { booking: BOOKING_ID },
      { orderBy: { createdAt: 'desc', id: 'desc' }, limit: 1 },
    );
  });

  it('answers null when the session has no dispute, and refuses a stranger', async () => {
    await expect(harness().service.forBooking(BOOKING_ID)).resolves.toBeNull();
    await expect(harness({ session: asStranger }).service.forBooking(BOOKING_ID)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });
});

describe('DisputeService operator reads', () => {
  it('lists open disputes oldest first with session, parties and reason', async () => {
    const { service, em } = harness({ session: asOperator, disputes: [dispute()] });
    await expect(service.listOpen()).resolves.toEqual([
      {
        id: 'dispute-1',
        bookingId: BOOKING_ID,
        raisedAt: RAISED_AT.toISOString(),
        raisedByName: 'Jamie Chen',
        reason: raise.reason,
        menteeName: 'Jamie Chen',
        mentorName: 'Alex Laurent',
        sessionStartsAt: STARTS_AT.toISOString(),
      },
    ]);
    expect(em.find).toHaveBeenCalledWith(
      Dispute,
      { status: 'open' },
      expect.objectContaining({ orderBy: { createdAt: 'asc', id: 'asc' } }),
    );
  });

  it('shows one dispute with its transcript, read through the operator path', async () => {
    const { service, textSessionService } = harness({ session: asOperator, disputes: [dispute()] });
    await expect(service.getForOperator('dispute-1')).resolves.toMatchObject({
      id: 'dispute-1',
      status: 'open',
      outcome: null,
      outcomeNote: null,
      resolvedAt: null,
      transcript: TRANSCRIPT,
      history: [],
    });
    expect(textSessionService.getForOperator).toHaveBeenCalledExactlyOnceWith(BOOKING_ID);
  });

  it('shows the operator the session\'s other disputes, newest first, with their outcomes', async () => {
    const earlier = dispute({
      id: 'dispute-0',
      status: 'resolved',
      outcome: 'no_refund',
      outcomeNote: 'Covered.',
      resolvedAt: STARTS_AT,
      createdAt: new Date('2026-10-08T10:40:00.000Z'),
    });
    const pending = dispute({ id: 'dispute-x', reason: 'Another view.', createdAt: RAISED_AT });
    const { service, em } = harness({ session: asOperator, disputes: [dispute(), earlier, pending] });
    const detail = await service.getForOperator('dispute-1');
    expect(detail.history).toEqual([
      {
        id: 'dispute-0',
        status: 'resolved',
        reason: earlier.reason,
        raisedAt: '2026-10-08T10:40:00.000Z',
        outcome: 'no_refund',
        outcomeNote: 'Covered.',
        resolvedAt: STARTS_AT.toISOString(),
      },
      expect.objectContaining({ id: 'dispute-x', outcome: null, outcomeNote: null, resolvedAt: null }),
    ]);
    expect(em.find).toHaveBeenCalledWith(
      Dispute,
      { booking: BOOKING_ID, id: { $ne: 'dispute-1' } },
      { orderBy: { createdAt: 'desc', id: 'desc' } },
    );
  });

  it('404s an unknown dispute without reading any transcript', async () => {
    const { service, textSessionService } = harness({ session: asOperator });
    await expect(service.getForOperator('nope')).rejects.toThrow(DISPUTE_NOT_FOUND_MESSAGE);
    expect(textSessionService.getForOperator).not.toHaveBeenCalled();
  });

  it.each([
    ['a mentee', asMentee],
    ['the mentor of the session', asMentor],
  ])('refuses %s every operator read', async (_who, session) => {
    const { service } = harness({ session, disputes: [dispute()] });
    await expect(service.listOpen()).rejects.toBeInstanceOf(ForbiddenError);
    await expect(service.getForOperator('dispute-1')).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe('DisputeService.resolve', () => {
  it('records the outcome under a row lock, then announces it after the commit', async () => {
    const open = dispute();
    const { service, em, eventBus } = harness({ session: asOperator, disputes: [open] });

    await expect(service.resolve('dispute-1', resolution, AFTER_START)).resolves.toMatchObject({
      status: 'resolved',
      outcome: 'manual_refund',
      outcomeNote: 'Refunded in Stripe by hand.',
      resolvedAt: AFTER_START.toISOString(),
    });
    expect(em.findOne).toHaveBeenCalledWith(Dispute, { id: 'dispute-1' }, { lockMode: LockMode.PESSIMISTIC_WRITE });
    expect(open.resolvedBy).toBe(OPERATOR_USER);
    expect(eventBus.emit).toHaveBeenCalledExactlyOnceWith('disputes.dispute.resolved', {
      disputeId: 'dispute-1',
      bookingId: BOOKING_ID,
      outcome: 'manual_refund',
    });
    expect(em.flush.mock.invocationCallOrder[0]).toBeLessThan(eventBus.emit.mock.invocationCallOrder[0]!);
  });

  it('uses the clock by default and accepts a booking relation given as a bare key', async () => {
    const open = dispute({ booking: BOOKING_ID as unknown as IBooking });
    const { service, eventBus } = harness({ session: asOperator, disputes: [open] });
    // The detail re-read needs the populated booking again.
    const detail = harness({ session: asOperator, disputes: [dispute({ status: 'resolved' })] });
    vi.spyOn(service, 'getForOperator').mockImplementation((id) => detail.service.getForOperator(id));
    await service.resolve('dispute-1', resolution);
    expect(open.resolvedAt).toEqual(AFTER_START);
    expect(eventBus.emit).toHaveBeenCalledWith(
      'disputes.dispute.resolved',
      expect.objectContaining({ bookingId: BOOKING_ID }),
    );
  });

  it('never overwrites a recorded outcome: a second resolve is a 409 and changes nothing', async () => {
    const resolved = dispute({ status: 'resolved', outcome: 'no_refund', outcomeNote: 'first' });
    const { service, em, eventBus } = harness({ session: asOperator, disputes: [resolved] });
    await expect(service.resolve('dispute-1', resolution, AFTER_START)).rejects.toThrow(
      DISPUTE_ALREADY_RESOLVED_MESSAGE,
    );
    expect(resolved.outcome).toBe('no_refund');
    expect(em.flush).not.toHaveBeenCalled();
    expect(eventBus.emit).not.toHaveBeenCalled();
  });

  it('404s an unknown dispute and refuses an operator whose account vanished', async () => {
    await expect(
      harness({ session: asOperator }).service.resolve('nope', resolution, AFTER_START),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      harness({ session: asOperator, disputes: [dispute()], operator: null }).service.resolve(
        'dispute-1',
        resolution,
        AFTER_START,
      ),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('refuses the mentor of the session: resolution is the operator\'s alone (D10)', async () => {
    const { service, em } = harness({ session: asMentor, disputes: [dispute()] });
    await expect(service.resolve('dispute-1', resolution, AFTER_START)).rejects.toBeInstanceOf(ForbiddenError);
    expect(em.transactional).not.toHaveBeenCalled();
  });
});

describe('DisputeService moves no money (R09)', () => {
  it('has no payment gateway among its dependencies, and the gateway records zero calls from raise to resolve', async () => {
    const gateway = new MockPaymentGateway();
    const prototype = Object.getPrototypeOf(gateway) as Record<string, unknown>;
    const calls = Object.getOwnPropertyNames(prototype)
      .filter((name) => name !== 'constructor' && typeof prototype[name] === 'function')
      .map((name) => vi.spyOn(gateway as unknown as Record<string, () => unknown>, name));
    expect(calls.length).toBeGreaterThanOrEqual(3);

    const mentee = harness({ session: asMentee });
    const operator = harness({ session: asOperator, disputes: [dispute()] });
    // Structural: the service keeps no gateway, so no code path in it can reach one.
    for (const service of [mentee.service, operator.service]) {
      expect(Object.keys(service).sort()).toEqual(['clock', 'em', 'eventBus', 'session', 'textSessionService']);
    }

    await mentee.service.raise(raise, AFTER_START);
    await operator.service.resolve('dispute-1', resolution, AFTER_START);

    for (const call of calls) expect(call).not.toHaveBeenCalled();
  });
});

describe('DisputeService session handling', () => {
  it('never leaves a rejected session promise unhandled', async () => {
    const failure = new Error('session lookup failed');
    const service = new DisputeService({
      em: {} as EntityManager,
      clock: { now: () => AFTER_START },
      eventBus: {} as EventBus,
      textSessionService: { getForOperator: vi.fn() },
      session: Promise.reject(failure),
    });
    await expect(service.listOpen()).rejects.toBe(failure);
  });
});
