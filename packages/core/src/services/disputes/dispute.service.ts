import {
  Booking,
  Dispute,
  LockMode,
  UniqueConstraintViolationException,
  User,
  type DisputeOutcome,
  type DisputeStatus,
  type EntityManager,
  type IBooking,
  type IDispute,
} from '@devmentor/db';
import type { EventBus } from '../../events/event-bus';
import { requireRole, type Session } from '../../http/auth';
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from '../../http/errors';
import type { Clock } from '../../time/clock';
import type { DisputeCreateInput } from '../../validators/disputes/dispute-create.schema';
import type { DisputeResolveInput } from '../../validators/disputes/dispute-resolve.schema';
import type { OperatorTranscriptDto, TextSessionService } from '../sessions/text-session.service';

export const DISPUTE_NOT_FOUND_MESSAGE = 'This dispute does not exist.';
export const DISPUTE_SESSION_NOT_FOUND_MESSAGE = 'This session does not exist.';
export const DISPUTE_NOT_A_PARTY_MESSAGE =
  'Only the mentee and the mentor of this session can raise or read a dispute about it.';
export const DISPUTE_NOT_CONFIRMED_MESSAGE =
  'Only a confirmed session can be disputed. A cancelled session is handled by its cancellation.';
export const DISPUTE_NOT_STARTED_MESSAGE =
  'A dispute is about a session that has taken place, and this one has not started yet.';
export const DISPUTE_ALREADY_OPEN_MESSAGE =
  'This session already has an open dispute. Its outcome will be shown here.';
export const DISPUTE_ALREADY_RESOLVED_MESSAGE =
  'This dispute is already resolved, and its recorded outcome stands.';

const OPEN_DISPUTE_CONSTRAINT = 'disputes_open_booking_unique';

/** A dispute as either party of its session sees it. */
export interface DisputeDto {
  id: string;
  bookingId: string;
  status: DisputeStatus;
  reason: string;
  raisedAt: string;
  raisedBy: 'mentee' | 'mentor';
  outcome: DisputeOutcome | null;
  outcomeNote: string | null;
  resolvedAt: string | null;
}

/** One row of the operator's list of open disputes. */
export interface OperatorDisputeSummaryDto {
  id: string;
  bookingId: string;
  raisedAt: string;
  raisedByName: string;
  reason: string;
  menteeName: string;
  mentorName: string;
  sessionStartsAt: string;
}

/** An earlier (or later) dispute about the same session, for the operator's history. */
export interface DisputeHistoryEntryDto {
  id: string;
  status: DisputeStatus;
  reason: string;
  raisedAt: string;
  outcome: DisputeOutcome | null;
  outcomeNote: string | null;
  resolvedAt: string | null;
}

/** The operator's detail: the dispute, its session, and the transcript to judge it by. */
export interface OperatorDisputeDetailDto extends OperatorDisputeSummaryDto {
  status: DisputeStatus;
  outcome: DisputeOutcome | null;
  outcomeNote: string | null;
  resolvedAt: string | null;
  transcript: OperatorTranscriptDto;
  /** The session's other disputes, newest first — a resolved one may be followed by another. */
  history: DisputeHistoryEntryDto[];
}

function constraintName(error: unknown): string | null {
  if (!(error instanceof UniqueConstraintViolationException)) return null;
  const value = (error as { constraint?: unknown }).constraint;
  return typeof value === 'string' ? value : null;
}

function relationId(value: unknown): string {
  return typeof value === 'string' ? value : (value as { id: string }).id;
}

function toDto(dispute: IDispute, booking: IBooking): DisputeDto {
  return {
    id: dispute.id,
    bookingId: booking.id,
    status: dispute.status,
    reason: dispute.reason,
    raisedAt: dispute.createdAt.toISOString(),
    raisedBy: relationId(dispute.raisedBy) === booking.mentee.id ? 'mentee' : 'mentor',
    outcome: dispute.outcome ?? null,
    outcomeNote: dispute.outcomeNote ?? null,
    resolvedAt: dispute.resolvedAt?.toISOString() ?? null,
  };
}

function toSummary(dispute: IDispute): OperatorDisputeSummaryDto {
  return {
    id: dispute.id,
    bookingId: dispute.booking.id,
    raisedAt: dispute.createdAt.toISOString(),
    raisedByName: dispute.raisedBy.displayName,
    reason: dispute.reason,
    menteeName: dispute.booking.mentee.displayName,
    mentorName: dispute.booking.mentorProfile.user.displayName,
    sessionStartsAt: dispute.booking.startsAt.toISOString(),
  };
}

const OPERATOR_POPULATE = [
  'raisedBy',
  'booking',
  'booking.mentee',
  'booking.mentorProfile',
  'booking.mentorProfile.user',
] as const;

/**
 * Quality disputes (E05-S03, D10/R09).
 *
 * A party of a held, confirmed session raises one; the operator reads the transcript and
 * records an outcome both parties see. **This service never moves money**: the payment
 * gateway is not among its dependencies, so no code path here can call it. A refund, when the
 * operator chooses one, is made by hand in the Stripe dashboard and recorded as
 * `manual_refund`. An open dispute pauses nothing (Q5: payouts run as before).
 */
export class DisputeService {
  private readonly em: EntityManager;
  private readonly clock: Clock;
  private readonly eventBus: EventBus;
  private readonly textSessionService: Pick<TextSessionService, 'getForOperator'>;
  private readonly session: Promise<Session | null>;

  constructor({
    em,
    clock,
    eventBus,
    textSessionService,
    session,
  }: {
    em: EntityManager;
    clock: Clock;
    eventBus: EventBus;
    textSessionService: Pick<TextSessionService, 'getForOperator'>;
    session: Promise<Session | null>;
  }) {
    this.em = em;
    this.clock = clock;
    this.eventBus = eventBus;
    this.textSessionService = textSessionService;
    this.session = session;
    void session.catch(() => undefined);
  }

  private async signedIn(): Promise<Session> {
    const session = await this.session;
    if (session === null) throw new UnauthorizedError();
    return session;
  }

  private async operator(): Promise<Session> {
    const session = await this.signedIn();
    requireRole(session, 'operator');
    return session;
  }

  /**
   * The booking, if the caller is one of its two parties. The party check comes **before** any
   * state check, so a stranger learns nothing about a session's status from the answer.
   */
  private async partyBooking(bookingId: string): Promise<{ session: Session; booking: IBooking }> {
    const session = await this.signedIn();
    const booking = await this.em.findOne(
      Booking,
      { id: bookingId },
      { populate: ['mentee', 'mentorProfile', 'mentorProfile.user'] },
    );
    if (booking === null) throw new NotFoundError(DISPUTE_SESSION_NOT_FOUND_MESSAGE);
    if (![booking.mentee.id, booking.mentorProfile.user.id].includes(session.userId)) {
      throw new ForbiddenError(DISPUTE_NOT_A_PARTY_MESSAGE);
    }
    return { session, booking };
  }

  /**
   * Raise a dispute about a confirmed session that has started (D10). One open dispute per
   * booking — the partial unique index arbitrates two parties raising at once, and the loser
   * gets the same 409 as a second raise. A dispute after a resolution is a new row.
   */
  async raise(input: DisputeCreateInput, now = this.clock.now()): Promise<DisputeDto> {
    const { session, booking } = await this.partyBooking(input.bookingId);
    if (booking.status !== 'confirmed') throw new ConflictError(DISPUTE_NOT_CONFIRMED_MESSAGE);
    if (booking.startsAt.getTime() > now.getTime()) {
      throw new ConflictError(DISPUTE_NOT_STARTED_MESSAGE);
    }
    const raisedBy = session.userId === booking.mentee.id ? booking.mentee : booking.mentorProfile.user;
    const dispute = this.em.create(Dispute, { booking, raisedBy, reason: input.reason, status: 'open' });
    try {
      this.em.persist(dispute);
      await this.em.flush();
    } catch (error) {
      if (constraintName(error) === OPEN_DISPUTE_CONSTRAINT) {
        throw new ConflictError(DISPUTE_ALREADY_OPEN_MESSAGE);
      }
      throw error;
    }
    return toDto(dispute, booking);
  }

  /** The session's latest dispute, for either party (its outcome once resolved), or `null`. */
  async forBooking(bookingId: string): Promise<DisputeDto | null> {
    const { booking } = await this.partyBooking(bookingId);
    const [latest] = await this.em.find(
      Dispute,
      { booking: booking.id },
      { orderBy: { createdAt: 'desc', id: 'desc' }, limit: 1 },
    );
    return latest === undefined ? null : toDto(latest, booking);
  }

  /** Every open dispute, oldest first. Operator-only. */
  async listOpen(): Promise<OperatorDisputeSummaryDto[]> {
    await this.operator();
    const disputes = await this.em.find(
      Dispute,
      { status: 'open' },
      { populate: [...OPERATOR_POPULATE], orderBy: { createdAt: 'asc', id: 'asc' } },
    );
    return disputes.map(toSummary);
  }

  /**
   * One dispute with its session's transcript (operator-only) — the only path to the operator
   * transcript read, which itself refuses a booking that was never disputed.
   */
  async getForOperator(id: string): Promise<OperatorDisputeDetailDto> {
    await this.operator();
    const dispute = await this.em.findOne(Dispute, { id }, { populate: [...OPERATOR_POPULATE] });
    if (dispute === null) throw new NotFoundError(DISPUTE_NOT_FOUND_MESSAGE);
    const others = await this.em.find(
      Dispute,
      { booking: dispute.booking.id, id: { $ne: dispute.id } },
      { orderBy: { createdAt: 'desc', id: 'desc' } },
    );
    return {
      ...toSummary(dispute),
      status: dispute.status,
      outcome: dispute.outcome ?? null,
      outcomeNote: dispute.outcomeNote ?? null,
      resolvedAt: dispute.resolvedAt?.toISOString() ?? null,
      transcript: await this.textSessionService.getForOperator(dispute.booking.id),
      history: others.map((other) => ({
        id: other.id,
        status: other.status,
        reason: other.reason,
        raisedAt: other.createdAt.toISOString(),
        outcome: other.outcome ?? null,
        outcomeNote: other.outcomeNote ?? null,
        resolvedAt: other.resolvedAt?.toISOString() ?? null,
      })),
    };
  }

  /**
   * Record the operator's outcome (D10). Only an **open** dispute can be resolved: the row is
   * locked, so two operators resolving at once get one winner and one 409, and a recorded
   * outcome is never overwritten — correcting one is a by-hand act under R18. Both parties are
   * told after the commit, through the `disputes.dispute.resolved` subscriber.
   */
  async resolve(id: string, input: DisputeResolveInput, now = this.clock.now()): Promise<OperatorDisputeDetailDto> {
    const session = await this.operator();
    const resolved = await this.em.transactional(async (tx) => {
      const dispute = await tx.findOne(Dispute, { id }, { lockMode: LockMode.PESSIMISTIC_WRITE });
      if (dispute === null) throw new NotFoundError(DISPUTE_NOT_FOUND_MESSAGE);
      if (dispute.status !== 'open') throw new ConflictError(DISPUTE_ALREADY_RESOLVED_MESSAGE);
      const operator = await tx.findOne(User, { id: session.userId });
      if (operator === null) throw new UnauthorizedError();
      dispute.status = 'resolved';
      dispute.outcome = input.outcome;
      dispute.outcomeNote = input.outcomeNote;
      dispute.resolvedBy = operator;
      dispute.resolvedAt = now;
      await tx.flush();
      return { disputeId: dispute.id, bookingId: relationId(dispute.booking), outcome: input.outcome };
    });
    await this.eventBus.emit('disputes.dispute.resolved', resolved);
    return this.getForOperator(id);
  }
}
