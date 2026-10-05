import {
  Booking,
  LockMode,
  MentorProfile,
  Slot,
  type ActiveBookingStatus,
  type EntityManager,
  type IBooking,
  type IMentorProfile,
  type ISlot,
} from '@devmentor/db';
import {
  SessionLengths,
  sessionLengthMinutes,
  type SessionLengthMinutes,
} from '../../domain/vocabularies/session-lengths';
import type { EventBus } from '../../events/event-bus';
import { requireRole, type Session } from '../../http/auth';
import {
  ConflictError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../../http/errors';
import type { Clock } from '../../time/clock';
import type { SlotCreateInput } from '../../validators/availability/slot-create.schema';
import { occupiesTime } from '../bookings/booking-occupancy';

const ACTIVE_SLOT_CONSTRAINT = 'slots_active_mentor_profile_starts_at_unique';
const LEAD_TIME_MS = 2 * 60 * 60 * 1000;
export const MAX_ACTIVE_SLOTS = 500;

/** Every length a slot can be booked at, shortest first. */
const SESSION_LENGTHS: readonly SessionLengthMinutes[] =
  SessionLengths.values.map(sessionLengthMinutes);
const LONGEST_SESSION_MS = Math.max(...SESSION_LENGTHS) * 60_000;
// Spelled out as `BookingService` does: the pair the slot index covers (`ACTIVE_BOOKING_STATUSES`).
const ACTIVE_STATUSES = { $in: ['pending', 'confirmed'] satisfies ActiveBookingStatus[] };

/** The booking a mentor has sold on one of their own slots. */
export interface SlotOwnerBookingDto {
  id: string;
  lengthMinutes: number;
  /** `pending` while the mentee pays, `confirmed` once the payment is verified. */
  status: ActiveBookingStatus;
}

export interface SlotOwnerDto {
  id: string;
  startsAt: string;
  /** Optional for source compatibility; live owner projections always include this key. */
  isFuture?: boolean;
  /**
   * The booking holding this slot, or `null` when nobody has booked it (#74). Optional for
   * source compatibility; live owner projections always include this key.
   */
  booking?: SlotOwnerBookingDto | null;
}

export interface SlotPublicDto {
  id: string;
  startsAt: string;
  meetsLeadTime: boolean;
  /**
   * The session lengths this slot can still be booked at: those whose
   * `[startsAt, startsAt + length)` interval hits none of the mentor's bookings (#74). Empty
   * when the time is taken. Computed with the same rule `BookingService.start` enforces, so
   * a length offered here is not refused by the overlap check.
   */
  viableLengths: SessionLengthMinutes[];
}

function toOwnerDto(slot: ISlot, now: Date, booking: IBooking | null = null): SlotOwnerDto {
  return {
    id: slot.id,
    startsAt: slot.startsAt.toISOString(),
    isFuture: slot.startsAt.getTime() >= now.getTime(),
    booking: booking === null
      ? null
      : {
          id: booking.id,
          lengthMinutes: booking.lengthMinutes,
          status: booking.status as ActiveBookingStatus,
        },
  };
}

const sessionStartParts = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'UTC',
});

/** `Friday 9 October 2026 at 14:00`, assembled from parts so ICU punctuation cannot vary it. */
function sessionStartLabel(at: Date): string {
  const part = Object.fromEntries(
    sessionStartParts.formatToParts(at).map(({ type, value }) => [type, value]),
  );
  return `${part.weekday} ${part.day} ${part.month} ${part.year} at ${part.hour}:${part.minute}`;
}

/**
 * Why a slot cannot be removed, naming the session that holds it. The time is spelled out
 * in UTC because a server message has no viewer time zone to use.
 */
export function bookedSlotMessage(booking: IBooking): string {
  const session = `a ${booking.lengthMinutes}-minute session on ${sessionStartLabel(booking.startsAt)} UTC`;
  return booking.status === 'confirmed'
    ? `This time is booked for ${session}. A booked time cannot be removed.`
    : `This time is held for ${session} while the mentee pays. Try again once the hold ends.`;
}

function constraintName(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const value = error as { code?: unknown; constraint?: unknown };
  return value.code === '23505' && typeof value.constraint === 'string'
    ? value.constraint
    : null;
}

export class SlotService {
  private readonly em: EntityManager;
  private readonly clock: Clock;
  private readonly eventBus: EventBus;
  private readonly session: Promise<Session | null>;

  constructor({
    em,
    clock,
    eventBus,
    session,
  }: {
    em: EntityManager;
    clock: Clock;
    eventBus: EventBus;
    session: Promise<Session | null>;
  }) {
    this.em = em;
    this.clock = clock;
    this.eventBus = eventBus;
    this.session = session;
    void session.catch(() => undefined);
  }

  private async mentorSession(): Promise<Session> {
    const session = await this.session;
    if (session === null) throw new UnauthorizedError();
    requireRole(session, 'mentor');
    return session;
  }

  private async ownerProfile(em: EntityManager, userId: string): Promise<IMentorProfile> {
    const profile = await em.findOne(
      MentorProfile,
      { user: userId },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    );
    if (profile === null) throw new NotFoundError('Your mentor profile does not exist.');
    return profile;
  }

  async listOwner(): Promise<SlotOwnerDto[]> {
    const session = await this.mentorSession();
    const now = this.clock.now();
    const profile = await this.em.findOne(MentorProfile, { user: session.userId });
    if (profile === null) throw new NotFoundError('Your mentor profile does not exist.');
    const slots = await this.em.find(
      Slot,
      { mentorProfile: profile.id, removedAt: null },
      { orderBy: { startsAt: 'asc' }, limit: MAX_ACTIVE_SLOTS },
    );
    const bookingBySlot = new Map<string, IBooking>();
    if (slots.length > 0) {
      const bookings = await this.em.find(Booking, {
        slot: { $in: slots.map((slot) => slot.id) },
        status: ACTIVE_STATUSES,
      });
      for (const booking of bookings) {
        if (occupiesTime(booking, now)) bookingBySlot.set(booking.slot.id, booking);
      }
    }
    return slots.map((slot) => toOwnerDto(slot, now, bookingBySlot.get(slot.id) ?? null));
  }

  async publish(input: SlotCreateInput): Promise<SlotOwnerDto> {
    const session = await this.mentorSession();
    const now = this.clock.now();
    const startsAt = new Date(input.startsAt);
    if (startsAt.getTime() < now.getTime()) {
      throw new ValidationError('Choose a start time that has not passed.', {
        startsAt: ['Choose a start time that has not passed.'],
      });
    }

    try {
      const slot = await this.em.transactional(async (tx) => {
        const profile = await this.ownerProfile(tx, session.userId);
        const activeCount = await tx.count(Slot, {
          mentorProfile: profile.id,
          removedAt: null,
        });
        if (activeCount >= MAX_ACTIVE_SLOTS) {
          throw new ValidationError(`You can publish up to ${MAX_ACTIVE_SLOTS} active times.`, {
            startsAt: ['Remove an existing time before publishing another.'],
          });
        }
        const created = tx.create(Slot, { mentorProfile: profile, startsAt, removedAt: null });
        profile.lastPublishedAvailabilityAt = now;
        tx.persist(created);
        await tx.flush();
        return created;
      });
      const dto = toOwnerDto(slot, now);
      await this.eventBus.emit('availability.slot.published', {
        mentorProfileId: slot.mentorProfile.id,
        slotId: slot.id,
        startsAt: dto.startsAt,
      });
      return dto;
    } catch (error) {
      if (constraintName(error) === ACTIVE_SLOT_CONSTRAINT) {
        throw new ConflictError('This start time is already published.');
      }
      throw error;
    }
  }

  async remove(id: string): Promise<{ id: string }> {
    const session = await this.mentorSession();
    const now = this.clock.now();
    return this.em.transactional(async (tx) => {
      const slot = await tx.findOne(
        Slot,
        { id, mentorProfile: { user: session.userId }, removedAt: null },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      if (slot === null) throw new NotFoundError('Slot not found.');
      // The slot row is locked, and `BookingService.start` locks it before inserting, so a
      // booking cannot appear between this read and the soft delete.
      const held = (await tx.find(Booking, { slot: slot.id, status: ACTIVE_STATUSES }))
        .find((booking) => occupiesTime(booking, now));
      if (held !== undefined) throw new ConflictError(bookedSlotMessage(held));
      slot.removedAt = now;
      await tx.flush();
      return { id: slot.id };
    });
  }

  async listPublic(mentorProfileId: string): Promise<SlotPublicDto[]> {
    const now = this.clock.now();
    const leadTimeBoundary = now.getTime() + LEAD_TIME_MS;
    const slots = await this.em.find(
      Slot,
      { mentorProfile: mentorProfileId, removedAt: null, startsAt: { $gte: now } },
      { orderBy: { startsAt: 'asc' }, limit: MAX_ACTIVE_SLOTS },
    );
    if (slots.length === 0) return [];

    // Every booking that could overlap any offered interval: one that ends after the first
    // slot starts and starts before the last slot's longest session ends. A booking on any of
    // the mentor's slots counts, because a 50-minute session at 14:00 occupies 14:30 too.
    const first = slots[0]!.startsAt;
    const last = slots[slots.length - 1]!.startsAt;
    const occupied = (await this.em.find(Booking, {
      mentorProfile: mentorProfileId,
      status: ACTIVE_STATUSES,
      startsAt: { $lt: new Date(last.getTime() + LONGEST_SESSION_MS) },
      endsAt: { $gt: first },
    })).filter((booking) => occupiesTime(booking, now));

    return slots.map((slot) => {
      const start = slot.startsAt.getTime();
      return {
        id: slot.id,
        startsAt: slot.startsAt.toISOString(),
        meetsLeadTime: start >= leadTimeBoundary,
        // Half-open, as the write path compares: touching sessions do not collide.
        viableLengths: SESSION_LENGTHS.filter((minutes) => {
          const end = start + minutes * 60_000;
          return !occupied.some((booking) =>
            booking.startsAt.getTime() < end && booking.endsAt.getTime() > start);
        }),
      };
    });
  }
}
