import { describe, expect, it, vi } from 'vitest';
import {
  Booking,
  MentorProfile,
  Slot,
  UniqueConstraintViolationException,
  type EntityManager,
  type IBooking,
  type IMentorProfile,
  type ISlot,
  type IUser,
} from '@devmentor/db';
import type { Session } from '../../http/auth';
import { ForbiddenError, NotFoundError, UnauthorizedError } from '../../http/errors';
import { bookedSlotMessage, MAX_ACTIVE_SLOTS, SlotService } from './slot.service';

const NOW = new Date('2026-09-10T12:00:00.000Z');
const USER_ID = '10000000-0000-4000-8000-000000000001';
const PROFILE_ID = '30000000-0000-4000-8000-000000000001';
const SLOT_ID = '40000000-0000-4000-8000-000000000001';

function user(overrides: Partial<IUser> = {}): IUser {
  return {
    id: USER_ID,
    email: 'ada@devmentor.test',
    displayName: 'Ada Lovelace',
    roles: ['mentee', 'mentor'],
    sessionVersion: 0,
    emailVerifiedAt: NOW,
    mentorProfile: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  } as IUser;
}

function profile(overrides: Partial<IMentorProfile> = {}): IMentorProfile {
  return {
    id: PROFILE_ID,
    user: user(),
    headline: '',
    bio: null,
    yearsOfExperience: 0,
    initialPublishDueAt: null,
    slug: null,
    publicWorkUrl: null,
    stackTags: [],
    publishedAt: null,
    lastPublishedAvailabilityAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  } as IMentorProfile;
}

function slot(startsAt: Date, overrides: Partial<ISlot> = {}): ISlot {
  return {
    id: SLOT_ID,
    mentorProfile: profile(),
    startsAt,
    removedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  } as ISlot;
}

const BOOKING_ID = '50000000-0000-4000-8000-000000000001';
const ACTIVE = { $in: ['pending', 'confirmed'] };

function booking(
  startsAt: Date,
  lengthMinutes: 25 | 50,
  overrides: Partial<IBooking> = {},
): IBooking {
  return {
    id: BOOKING_ID,
    slot: { id: SLOT_ID },
    lengthMinutes,
    status: 'confirmed',
    startsAt,
    endsAt: new Date(startsAt.getTime() + lengthMinutes * 60_000),
    expiresAt: null,
    ...overrides,
  } as IBooking;
}

function uniqueViolation(constraint?: string): UniqueConstraintViolationException {
  const error = Object.create(UniqueConstraintViolationException.prototype) as
    UniqueConstraintViolationException & { code: string; constraint?: string };
  error.code = '23505';
  if (constraint !== undefined) error.constraint = constraint;
  return error;
}

function makeHarness({
  session = { userId: USER_ID, roles: ['mentee', 'mentor'] },
  storedProfile = profile(),
  slots = [],
  bookings = [],
  activeSlotCount = 0,
}: {
  session?: Session | null | Promise<Session | null>;
  storedProfile?: IMentorProfile | null;
  slots?: ISlot[];
  bookings?: IBooking[];
  activeSlotCount?: number;
} = {}) {
  let createdSlot: ISlot | null = null;
  const tx = {
    findOne: vi.fn(async (entity: unknown) =>
      entity === MentorProfile ? storedProfile : slots[0] ?? null,
    ),
    count: vi.fn(async () => activeSlotCount),
    find: vi.fn(async () => bookings),
    create: vi.fn((_entity: unknown, data: Record<string, unknown>) => {
      createdSlot = slot(data.startsAt as Date, {
        mentorProfile: data.mentorProfile as IMentorProfile,
        removedAt: data.removedAt as Date | null,
      });
      return createdSlot;
    }),
    persist: vi.fn(),
    flush: vi.fn(async () => undefined),
  };
  const em = {
    findOne: vi.fn(async () => storedProfile),
    find: vi.fn(async (entity: unknown) => (entity === Booking ? bookings : slots)),
    transactional: vi.fn(async (run: (inner: typeof tx) => unknown) => run(tx)),
  };
  const eventBus = { emit: vi.fn(async () => undefined) };
  const sessionPromise = session instanceof Promise ? session : Promise.resolve(session);
  const clock = { now: vi.fn(() => NOW) };
  const service = new SlotService({
    em: em as unknown as EntityManager,
    clock,
    eventBus: eventBus as never,
    session: sessionPromise,
  });
  return {
    service,
    em,
    tx,
    eventBus,
    clock,
    storedProfile,
    get createdSlot() {
      return createdSlot;
    },
  };
}

describe('SlotService owner reads', () => {
  it('lists active owner slots with one authoritative inclusive future-state snapshot', async () => {
    const slots = [
      slot(new Date('2026-09-10T11:59:59.999Z')),
      slot(NOW, { id: `${SLOT_ID.slice(0, -1)}2` }),
      slot(new Date('2026-09-10T14:00:00.000Z'), { id: `${SLOT_ID.slice(0, -1)}3` }),
    ];
    const h = makeHarness({ slots });

    await expect(h.service.listOwner()).resolves.toEqual([
      { id: SLOT_ID, startsAt: '2026-09-10T11:59:59.999Z', isFuture: false, booking: null },
      {
        id: `${SLOT_ID.slice(0, -1)}2`,
        startsAt: NOW.toISOString(),
        isFuture: true,
        booking: null,
      },
      {
        id: `${SLOT_ID.slice(0, -1)}3`,
        startsAt: '2026-09-10T14:00:00.000Z',
        isFuture: true,
        booking: null,
      },
    ]);
    expect(h.clock.now).toHaveBeenCalledOnce();
    expect(h.em.findOne).toHaveBeenCalledWith(MentorProfile, { user: USER_ID });
    expect(h.em.find).toHaveBeenCalledWith(
      Slot,
      { mentorProfile: PROFILE_ID, removedAt: null },
      { orderBy: { startsAt: 'asc' }, limit: MAX_ACTIVE_SLOTS },
    );
    expect(h.em.find).toHaveBeenCalledWith(Booking, {
      slot: { $in: [SLOT_ID, `${SLOT_ID.slice(0, -1)}2`, `${SLOT_ID.slice(0, -1)}3`] },
      status: ACTIVE,
    });
  });

  it('marks the slots the mentor has sold, and only while the booking holds the time', async () => {
    const sold = slot(new Date('2026-09-10T14:00:00.000Z'));
    const held = slot(new Date('2026-09-10T15:00:00.000Z'), { id: `${SLOT_ID.slice(0, -1)}2` });
    const lapsed = slot(new Date('2026-09-10T16:00:00.000Z'), { id: `${SLOT_ID.slice(0, -1)}3` });
    const h = makeHarness({
      slots: [sold, held, lapsed],
      bookings: [
        booking(sold.startsAt, 50),
        booking(held.startsAt, 25, {
          id: `${BOOKING_ID.slice(0, -1)}2`,
          slot: { id: held.id } as ISlot,
          status: 'pending',
          expiresAt: new Date(NOW.getTime() + 60_000),
        }),
        booking(lapsed.startsAt, 25, {
          id: `${BOOKING_ID.slice(0, -1)}3`,
          slot: { id: lapsed.id } as ISlot,
          status: 'pending',
          expiresAt: NOW,
        }),
      ],
    });

    const listed = await h.service.listOwner();
    expect(listed.map((item) => item.booking)).toEqual([
      { id: BOOKING_ID, lengthMinutes: 50, status: 'confirmed' },
      { id: `${BOOKING_ID.slice(0, -1)}2`, lengthMinutes: 25, status: 'pending' },
      null,
    ]);
  });

  it('does not query bookings when the mentor has published nothing', async () => {
    const h = makeHarness({ slots: [] });
    await expect(h.service.listOwner()).resolves.toEqual([]);
    expect(h.em.find).toHaveBeenCalledOnce();
  });

  it('requires an authenticated mentor with an owner profile', async () => {
    await expect(makeHarness({ session: null }).service.listOwner()).rejects.toThrow(
      UnauthorizedError,
    );
    await expect(
      makeHarness({ session: { userId: USER_ID, roles: ['mentee'] } }).service.listOwner(),
    ).rejects.toThrow(ForbiddenError);
    await expect(makeHarness({ storedProfile: null }).service.listOwner()).rejects.toThrow(
      NotFoundError,
    );
    const failure = new Error('session lookup failed');
    await expect(
      makeHarness({ session: Promise.reject(failure) }).service.listOwner(),
    ).rejects.toBe(failure);
  });
});

describe('SlotService publication', () => {
  it('publishes under the profile lock, advances the ordering key and emits after commit', async () => {
    const h = makeHarness();
    await expect(
      h.service.publish({ startsAt: '2026-09-10T14:00:00.000Z' }),
    ).resolves.toEqual({
      id: SLOT_ID,
      startsAt: '2026-09-10T14:00:00.000Z',
      isFuture: true,
      booking: null,
    });

    expect(h.tx.findOne).toHaveBeenCalledWith(
      MentorProfile,
      { user: USER_ID },
      { lockMode: expect.anything() },
    );
    expect(h.createdSlot?.mentorProfile).toBe(h.storedProfile);
    expect(h.tx.count).toHaveBeenCalledWith(Slot, {
      mentorProfile: PROFILE_ID,
      removedAt: null,
    });
    expect(h.storedProfile?.lastPublishedAvailabilityAt).toBe(NOW);
    expect(h.tx.persist).toHaveBeenCalledWith(h.createdSlot);
    expect(h.tx.flush).toHaveBeenCalledOnce();
    expect(h.eventBus.emit).toHaveBeenCalledWith('availability.slot.published', {
      mentorProfileId: PROFILE_ID,
      slotId: SLOT_ID,
      startsAt: '2026-09-10T14:00:00.000Z',
    });
  });

  it('accepts a start exactly at now because it is not in the past', async () => {
    await expect(
      makeHarness().service.publish({ startsAt: NOW.toISOString() }),
    ).resolves.toMatchObject({ startsAt: NOW.toISOString() });
  });

  it('serializes and refuses publication at the active-slot cap', async () => {
    const h = makeHarness({ activeSlotCount: MAX_ACTIVE_SLOTS });

    await expect(h.service.publish({ startsAt: NOW.toISOString() })).rejects.toMatchObject({
      code: 'validation_failed',
      message: `You can publish up to ${MAX_ACTIVE_SLOTS} active times.`,
      fieldErrors: { startsAt: ['Remove an existing time before publishing another.'] },
    });
    expect(h.tx.create).not.toHaveBeenCalled();
    expect(h.tx.flush).not.toHaveBeenCalled();
  });

  it('accepts the last active slot before the cap', async () => {
    await expect(
      makeHarness({ activeSlotCount: MAX_ACTIVE_SLOTS - 1 }).service.publish({
        startsAt: NOW.toISOString(),
      }),
    ).resolves.toMatchObject({ id: SLOT_ID });
  });

  it('refuses a past start before opening a transaction', async () => {
    const h = makeHarness();
    await expect(
      h.service.publish({ startsAt: '2026-09-10T11:59:59.999Z' }),
    ).rejects.toMatchObject({
      code: 'validation_failed',
      fieldErrors: { startsAt: ['Choose a start time that has not passed.'] },
    });
    expect(h.em.transactional).not.toHaveBeenCalled();
  });

  it('requires the owner profile inside the publication transaction', async () => {
    await expect(
      makeHarness({ storedProfile: null }).service.publish({ startsAt: NOW.toISOString() }),
    ).rejects.toThrow(NotFoundError);
  });

  it('maps only the active-slot constraint race to conflict', async () => {
    const h = makeHarness();
    h.tx.flush.mockRejectedValueOnce(
      uniqueViolation('slots_active_mentor_profile_starts_at_unique'),
    );
    await expect(h.service.publish({ startsAt: NOW.toISOString() })).rejects.toMatchObject({
      code: 'conflict',
      message: 'This start time is already published.',
    });
    expect(h.eventBus.emit).not.toHaveBeenCalled();
  });

  it('maps a duplicate from another module graph without relying on class identity', async () => {
    const h = makeHarness();
    const foreignDriverError = Object.assign(new Error('duplicate key'), {
      code: '23505',
      constraint: 'slots_active_mentor_profile_starts_at_unique',
    });
    h.tx.flush.mockRejectedValueOnce(foreignDriverError);

    await expect(h.service.publish({ startsAt: NOW.toISOString() })).rejects.toMatchObject({
      code: 'conflict',
      message: 'This start time is already published.',
    });
  });

  it.each([
    new Error('database unavailable'),
    'database unavailable',
    null,
    uniqueViolation(),
    uniqueViolation('some_other_unique'),
    Object.assign(new Error('wrong database code'), {
      code: '23503',
      constraint: 'slots_active_mentor_profile_starts_at_unique',
    }),
  ])('does not disguise an unrelated publication failure', async (failure) => {
    const h = makeHarness();
    h.tx.flush.mockRejectedValueOnce(failure);
    await expect(h.service.publish({ startsAt: NOW.toISOString() })).rejects.toBe(failure);
  });
});

describe('SlotService removal', () => {
  it('locks and soft-removes only an active slot owned by the caller', async () => {
    const owned = slot(new Date('2026-09-10T14:00:00.000Z'));
    const h = makeHarness({ slots: [owned] });
    await expect(h.service.remove(SLOT_ID)).resolves.toEqual({ id: SLOT_ID });
    expect(h.tx.findOne).toHaveBeenCalledWith(
      Slot,
      { id: SLOT_ID, mentorProfile: { user: USER_ID }, removedAt: null },
      { lockMode: expect.anything() },
    );
    expect(h.tx.find).toHaveBeenCalledWith(Booking, { slot: SLOT_ID, status: ACTIVE });
    expect(owned.removedAt).toBe(NOW);
    expect(h.tx.flush).toHaveBeenCalledOnce();
  });

  it('refuses a booked slot and names the session instead of removing it silently', async () => {
    const owned = slot(new Date('2026-10-09T14:00:00.000Z'));
    const h = makeHarness({ slots: [owned], bookings: [booking(owned.startsAt, 50)] });

    await expect(h.service.remove(SLOT_ID)).rejects.toMatchObject({
      code: 'conflict',
      message:
        'This time is booked for a 50-minute session on Friday 9 October 2026 at 14:00 UTC. '
        + 'A booked time cannot be removed.',
    });
    expect(owned.removedAt).toBeNull();
    expect(h.tx.flush).not.toHaveBeenCalled();
  });

  it('refuses a slot held for payment, including a hold with no expiry', async () => {
    for (const expiresAt of [new Date(NOW.getTime() + 1), null]) {
      const owned = slot(new Date('2026-10-09T14:00:00.000Z'));
      const h = makeHarness({
        slots: [owned],
        bookings: [booking(owned.startsAt, 25, { status: 'pending', expiresAt })],
      });
      await expect(h.service.remove(SLOT_ID)).rejects.toMatchObject({
        code: 'conflict',
        message:
          'This time is held for a 25-minute session on Friday 9 October 2026 at 14:00 UTC '
          + 'while the mentee pays. Try again once the hold ends.',
      });
      expect(owned.removedAt).toBeNull();
    }
  });

  it('removes a slot whose only hold has lapsed', async () => {
    const owned = slot(new Date('2026-09-10T14:00:00.000Z'));
    const h = makeHarness({
      slots: [owned],
      bookings: [booking(owned.startsAt, 25, { status: 'pending', expiresAt: NOW })],
    });
    await expect(h.service.remove(SLOT_ID)).resolves.toEqual({ id: SLOT_ID });
    expect(owned.removedAt).toBe(NOW);
  });

  it('does not reveal whether a slot is absent, removed, or belongs to another owner', async () => {
    const h = makeHarness({ slots: [] });
    await expect(h.service.remove(SLOT_ID)).rejects.toThrow(NotFoundError);
    expect(h.tx.flush).not.toHaveBeenCalled();
    expect(h.tx.findOne).toHaveBeenCalledWith(
      Slot,
      expect.objectContaining({ mentorProfile: { user: USER_ID } }),
      expect.anything(),
    );
  });
});

describe('SlotService public reads', () => {
  it('returns active future slots and applies the exact inclusive two-hour boundary', async () => {
    const beforeBoundary = slot(new Date('2026-09-10T13:59:59.999Z'));
    const exactBoundary = slot(new Date('2026-09-10T14:00:00.000Z'), {
      id: `${SLOT_ID.slice(0, -1)}2`,
    });
    const h = makeHarness({ slots: [beforeBoundary, exactBoundary] });

    await expect(h.service.listPublic(PROFILE_ID)).resolves.toEqual([
      {
        id: SLOT_ID,
        startsAt: '2026-09-10T13:59:59.999Z',
        meetsLeadTime: false,
        viableLengths: [25, 50],
      },
      {
        id: `${SLOT_ID.slice(0, -1)}2`,
        startsAt: '2026-09-10T14:00:00.000Z',
        meetsLeadTime: true,
        viableLengths: [25, 50],
      },
    ]);
    expect(h.em.find).toHaveBeenCalledWith(
      Slot,
      { mentorProfile: PROFILE_ID, removedAt: null, startsAt: { $gte: NOW } },
      { orderBy: { startsAt: 'asc' }, limit: MAX_ACTIVE_SLOTS },
    );
    expect(h.em.find).toHaveBeenCalledWith(Booking, {
      mentorProfile: PROFILE_ID,
      status: ACTIVE,
      startsAt: { $lt: new Date('2026-09-10T14:50:00.000Z') },
      endsAt: { $gt: new Date('2026-09-10T13:59:59.999Z') },
    });
  });

  it('offers only the lengths whose interval hits none of the mentor\'s bookings', async () => {
    const at = (time: string) => new Date(`2026-09-10T${time}:00.000Z`);
    const ids = ['1', '2', '3', '4', '5'].map((n) => `${SLOT_ID.slice(0, -1)}${n}`);
    const h = makeHarness({
      slots: [
        slot(at('15:00'), { id: ids[0] }),
        slot(at('15:30'), { id: ids[1] }),
        slot(at('16:00'), { id: ids[2] }),
        slot(at('17:00'), { id: ids[3] }),
        slot(at('18:00'), { id: ids[4] }),
      ],
      bookings: [
        // A session at 15:30 takes that slot and leaves 15:00 only 25 minutes.
        booking(at('15:30'), 25),
        // Back to back at 16:25: 16:00 keeps 25 minutes (touching is not overlapping).
        booking(at('16:25'), 25, { id: `${BOOKING_ID.slice(0, -1)}2` }),
        // A lapsed hold at 17:00 holds nothing.
        booking(at('17:00'), 50, {
          id: `${BOOKING_ID.slice(0, -1)}3`,
          status: 'pending',
          expiresAt: NOW,
        }),
        // A live hold at 18:00 does.
        booking(at('18:00'), 25, {
          id: `${BOOKING_ID.slice(0, -1)}4`,
          status: 'pending',
          expiresAt: new Date(NOW.getTime() + 60_000),
        }),
      ],
    });

    const listed = await h.service.listPublic(PROFILE_ID);
    expect(listed.map((item) => [item.id, item.viableLengths])).toEqual([
      [ids[0], [25]],
      [ids[1], []],
      [ids[2], [25]],
      [ids[3], [25, 50]],
      [ids[4], []],
    ]);
  });

  it('does not query bookings when no time is published', async () => {
    const h = makeHarness({ slots: [] });
    await expect(h.service.listPublic(PROFILE_ID)).resolves.toEqual([]);
    expect(h.em.find).toHaveBeenCalledOnce();
  });
});

describe('bookedSlotMessage', () => {
  it('names a confirmed session and a held one differently', () => {
    const startsAt = new Date('2026-10-09T09:05:00.000Z');
    expect(bookedSlotMessage(booking(startsAt, 25))).toContain('booked for a 25-minute session');
    expect(
      bookedSlotMessage(booking(startsAt, 50, { status: 'pending' })),
    ).toContain('held for a 50-minute session on Friday 9 October 2026 at 09:05 UTC');
  });
});
