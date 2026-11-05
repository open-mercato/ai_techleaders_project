import {
  Invitation,
  InvitationBatch,
  LockMode,
  MentorProfile,
  Slot,
  UniqueConstraintViolationException,
  User,
  type EntityManager,
  type IInvitation,
  type IInvitationBatch,
  type Role,
} from '@devmentor/db';
import type { AppEnv } from '../../config/env';
import type { EventBus } from '../../events/event-bus';
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from '../../http/errors';
import type { Session } from '../../http/auth';
import { requireRole } from '../../http/auth';
import type { Logger } from '../../logger';
import type { Clock } from '../../time/clock';
import type { StackTag } from '../../domain/vocabularies/stack-tags';
import type { TokenService } from '../auth/token.service';
import type { PendingRolesChange, UserService } from '../auth/user.service';
import type { Mailer } from '../notifications/mailer.port';

const INVALID_INVITATION_MESSAGE = 'This invitation is not valid.';
const PENDING_EMAIL_CONSTRAINT = 'invitations_pending_email_unique';
const BATCH_NUMBER_CONSTRAINT = 'invitation_batches_number_unique';

/**
 * How many invitations one batch holds (R17). A counted rule, not a column: every row
 * created in the batch counts, **revoked rows included** — a revoke never frees a seat,
 * because R17 counts invitations sent and a freed seat would let a failing test batch be
 * shrunk below 20 and its D18 result erased.
 */
export const INVITATION_BATCH_SIZE = 20;

/** D18: fewer than this many publishers in the test batch stops further invitations. */
export const D18_REQUIRED_PUBLISHERS = 5;

export const BATCH_FULL_MESSAGE = 'This batch is full; open a new batch.';
/** Batch 0 holds the invitations created by hand before batches existed (the backfill). */
const BACKFILL_BATCH_NUMBER = 0;
export const BATCH_ZERO_CLOSED_MESSAGE =
  'Batch 0 holds the invitations sent before batches existed and takes no new ones. Open a batch.';
export const TEST_BATCH_RESEND_MESSAGE =
  'This invitation expired in the batch D18 is measured on; its result is recorded and it cannot be resent.';
export const INVITATIONS_STOPPED_MESSAGE =
  'Invitations are stopped: fewer than 5 of the first 20 published within two weeks; ' +
  'interview the decliners first.';
const BATCH_NOT_FOUND_MESSAGE = 'No such invitation batch.';
const PENDING_DUPLICATE_MESSAGE =
  'This address already has an unresolved invitation. Resend or revoke it first.';

export interface InvitationPublicDto {
  email: string;
  stackTags: readonly StackTag[];
  expiresAt: string;
}

export interface InvitationCreateInput {
  email: string;
  stackTags: readonly StackTag[];
}

export interface CreatedInvitation {
  id: string;
  email: string;
  link: string;
  expiresAt: string;
}

/**
 * What the operator sees once after creating an invitation. `link` carries the raw token
 * and is never stored or shown again; `emailSent` is false when the mailer refused, in
 * which case the operator delivers the link by hand.
 */
export interface CreatedBatchInvitation extends CreatedInvitation {
  emailSent: boolean;
}

export interface OpenedBatch {
  id: string;
  number: number;
}

/**
 * The D18 stop, recomputed from rows every time — there is no stored flag to drift.
 * `batchNumber`/`publishers` name the test batch whenever one exists, stopped or not.
 */
export interface InvitationsStop {
  stopped: boolean;
  batchNumber?: number;
  publishers?: number;
  required: number;
}

export interface AcceptedInvitation {
  roles: readonly Role[];
  publishDueAt: string;
  sessionVersion: number;
  userId: string;
}

export interface ResentInvitation {
  id: string;
  link: string;
  expiresAt: string;
}

export interface InvitationViewer {
  email: string;
  displayName: string;
  emailVerified: boolean;
}

interface AcceptanceCommit extends AcceptedInvitation {
  invitationId: string;
  rolesChange: PendingRolesChange;
}

function addDays(value: Date, days: number): Date {
  return new Date(value.getTime() + days * 24 * 60 * 60 * 1000);
}

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function invalidInvitation(): NotFoundError {
  return new NotFoundError(INVALID_INVITATION_MESSAGE);
}

function isPending(invitation: IInvitation): boolean {
  return invitation.acceptedAt == null && invitation.revokedAt == null;
}

function isUsable(invitation: IInvitation, now: Date): boolean {
  return isPending(invitation) && invitation.expiresAt.getTime() > now.getTime();
}

export type InvitationState = 'pending' | 'expired' | 'revoked' | 'accepted';

/** One row of a batch's two-week publish report. Never carries a token. */
export interface InvitationReportRow {
  id: string;
  email: string;
  stackTags: readonly StackTag[];
  state: InvitationState;
  acceptedAt: string | null;
  /** The deadline the mentor was shown at acceptance — never recomputed. */
  publishDueAt: string | null;
  /** `null` for a row that was not accepted: its state is the answer. */
  published: PublishVerdict | null;
}

/** The count line: sent includes revoked rows (a revoke never frees a seat). */
export interface BatchCounts {
  sent: number;
  accepted: number;
  published: number;
}

export interface BatchReport {
  batch: { id: string; number: number };
  rows: InvitationReportRow[];
  counts: BatchCounts;
}

export interface BatchSummary {
  id: string;
  number: number;
  openedAt: string;
  /** The opener's display name; `null` for the backfilled batch 0. */
  openedBy: string | null;
  resumedAt: string | null;
  counts: BatchCounts;
}

export interface BatchOverview {
  /** Newest batch first. */
  batches: BatchSummary[];
  stop: InvitationsStop;
}

function stateOf(invitation: IInvitation, now: Date): InvitationState {
  if (invitation.acceptedAt != null) return 'accepted';
  if (invitation.revokedAt != null) return 'revoked';
  return invitation.expiresAt.getTime() <= now.getTime() ? 'expired' : 'pending';
}

/** An accepted invitation's publish verdict (D18), or `null` while it is not accepted. */
export type PublishVerdict = 'yes' | 'no' | 'pending';

/**
 * Did the accepted mentor publish in time? `slotTimes` are the creation instants of every
 * slot they ever published, oldest first — removed slots included, because D18 measures the
 * act of publishing. Only a slot created inside this invitation's window counts: from
 * acceptance to `publishDueAt`, both ends inclusive. A slot from an earlier mentorship (a
 * re-invited former mentor keeps their profile) proves nothing about this one.
 */
function publishVerdict(
  invitation: IInvitation,
  slotTimes: readonly Date[] | undefined,
  now: Date,
): PublishVerdict | null {
  if (invitation.acceptedAt == null || invitation.publishDueAt == null) return null;
  const from = invitation.acceptedAt.getTime();
  const due = invitation.publishDueAt.getTime();
  if (slotTimes?.some((at) => at.getTime() >= from && at.getTime() <= due)) return 'yes';
  return now.getTime() < due ? 'pending' : 'no';
}

/** No later event can change this row's contribution to the D18 count. */
function isDecided(invitation: IInvitation, verdict: PublishVerdict | null, now: Date): boolean {
  if (invitation.revokedAt != null) return true;
  if (verdict !== null) return verdict !== 'pending';
  return invitation.expiresAt.getTime() <= now.getTime();
}

function countsOf(rows: readonly IInvitation[], verdicts: readonly (PublishVerdict | null)[]): BatchCounts {
  return {
    sent: rows.length,
    accepted: rows.filter((row) => row.acceptedAt != null).length,
    published: verdicts.filter((verdict) => verdict === 'yes').length,
  };
}

function relationId(value: unknown): string | null {
  if (value == null) return null;
  return typeof value === 'string' ? value : (value as { id: string }).id;
}

function constraintName(error: unknown): string | null {
  if (!(error instanceof UniqueConstraintViolationException)) {
    return null;
  }
  const value = (error as { constraint?: unknown }).constraint;
  return typeof value === 'string' ? value : null;
}

export class InvitationService {
  private readonly em: EntityManager;
  private readonly env: AppEnv;
  private readonly clock: Clock;
  private readonly tokenService: TokenService;
  private readonly userService: UserService;
  private readonly eventBus: EventBus;
  private readonly mailer: Mailer;
  private readonly logger: Logger;
  private readonly session: Promise<Session | null>;

  constructor({
    em,
    env,
    clock,
    tokenService,
    userService,
    eventBus,
    mailer,
    logger,
    session,
  }: {
    em: EntityManager;
    env: AppEnv;
    clock: Clock;
    tokenService: TokenService;
    userService: UserService;
    eventBus: EventBus;
    mailer: Mailer;
    logger: Logger;
    session: Promise<Session | null>;
  }) {
    this.em = em;
    this.env = env;
    this.clock = clock;
    this.tokenService = tokenService;
    this.userService = userService;
    this.eventBus = eventBus;
    this.mailer = mailer;
    this.logger = logger;
    this.session = session;
  }

  private async requireOperator(): Promise<Session> {
    const session = await this.session;
    if (session === null) {
      throw new UnauthorizedError();
    }
    requireRole(session, 'operator');
    return session;
  }

  /**
   * Open the next batch (R17) — a deliberate operator act, never implied by a 21st create.
   * Refused while the D18 stop holds, because opening a batch *is* preparing more
   * invitations, and while the newest in-product batch still has a free seat: batches fill
   * in order, so the first batch to reach 20 — the D18 test batch — is always the one the
   * operator was filling, never an older one topped up later. Two operators opening at once race on the unique `number`; the loser is
   * told to reload rather than silently given the same batch.
   */
  async openBatch(now = this.clock.now()): Promise<OpenedBatch> {
    const session = await this.requireOperator();
    try {
      return await this.em.transactional(async (tx) => {
        if ((await this.invitationsStopped(now, tx)).stopped) {
          throw new ConflictError(INVITATIONS_STOPPED_MESSAGE);
        }
        const newest = await this.newestBatch(tx);
        if (
          newest !== undefined &&
          newest.number !== BACKFILL_BATCH_NUMBER &&
          (await tx.count(Invitation, { batch: newest.id })) < INVITATION_BATCH_SIZE
        ) {
          throw new ConflictError(
            `Batch ${newest.number} still has free places. Fill it before opening the next batch.`,
          );
        }
        const batch = tx.create(InvitationBatch, {
          number: (newest?.number ?? 0) + 1,
          openedBy: session.userId,
        });
        tx.persist(batch);
        await tx.flush();
        return { id: batch.id, number: batch.number };
      });
    } catch (error) {
      if (constraintName(error) === BATCH_NUMBER_CONSTRAINT) {
        throw new ConflictError('Another batch was opened at the same time. Reload the page.');
      }
      throw error;
    }
  }

  /** The highest-numbered batch. `find` + `limit`: MikroORM refuses an empty-`where` `findOne`. */
  private async newestBatch(em: EntityManager): Promise<IInvitationBatch | undefined> {
    const [newest] = await em.find(
      InvitationBatch,
      {},
      { orderBy: { number: 'desc' }, limit: 1 },
    );
    return newest;
  }

  /**
   * Create one invitation inside a batch (R16, R17, D18).
   *
   * Only the newest batch takes invitations, and never the backfilled batch 0: otherwise an
   * older batch could be topped up to 20 and take over the D18 test-batch designation (Q2).
   * The batch row is locked first (`PESSIMISTIC_WRITE`), which is what makes two creates
   * racing at 19/20 serialize: the second one counts 20 and is refused. The stop is checked
   * under the same lock. The per-person rules are the E02-S01 ones, unchanged. The mail is
   * sent after commit and is best-effort: the invitation is the durable record, and a
   * rejected send only turns `emailSent` false so the operator delivers the link by hand.
   */
  async createInBatch(
    batchId: string,
    input: InvitationCreateInput,
    now = this.clock.now(),
  ): Promise<CreatedBatchInvitation> {
    await this.requireOperator();
    const email = normalizeEmail(input.email);
    const expiresAt = addDays(now, this.env.INVITATION_TTL_DAYS);
    const pair = this.tokenService.mintOpaqueToken();

    let invitation: IInvitation;
    try {
      invitation = await this.em.transactional(async (tx) => {
        const batch = await tx.findOne(
          InvitationBatch,
          { id: batchId },
          { lockMode: LockMode.PESSIMISTIC_WRITE },
        );
        if (batch === null) {
          throw new NotFoundError(BATCH_NOT_FOUND_MESSAGE);
        }
        if ((await this.invitationsStopped(now, tx)).stopped) {
          throw new ConflictError(INVITATIONS_STOPPED_MESSAGE);
        }
        if (batch.number === BACKFILL_BATCH_NUMBER) {
          throw new ConflictError(BATCH_ZERO_CLOSED_MESSAGE);
        }
        const newest = await this.newestBatch(tx);
        if (newest?.id !== batch.id) {
          throw new ConflictError(`Invite into the newest batch, Batch ${newest?.number}.`);
        }
        if ((await tx.count(Invitation, { batch: batch.id })) >= INVITATION_BATCH_SIZE) {
          throw new ConflictError(BATCH_FULL_MESSAGE);
        }

        const user = await tx.findOne(User, { email }, { lockMode: LockMode.PESSIMISTIC_WRITE });
        if (user?.roles.includes('mentor')) {
          throw new ConflictError('This person is already a mentor.');
        }

        const pending = await tx.findOne(Invitation, {
          email,
          acceptedAt: null,
          revokedAt: null,
        });
        if (pending !== null) {
          throw new ConflictError(PENDING_DUPLICATE_MESSAGE);
        }

        const created = tx.create(Invitation, {
          email,
          tokenHash: pair.tokenHash,
          stackTags: [...input.stackTags],
          expiresAt,
          batch,
        });
        tx.persist(created);
        await tx.flush();
        return created;
      });
    } catch (error) {
      if (constraintName(error) === PENDING_EMAIL_CONSTRAINT) {
        throw new ConflictError(PENDING_DUPLICATE_MESSAGE);
      }
      throw error;
    }

    const link = new URL(`/invitation/${pair.token}`, this.env.APP_URL).toString();
    return {
      id: invitation.id,
      email: invitation.email,
      link,
      expiresAt: invitation.expiresAt.toISOString(),
      emailSent: await this.sendInvitationMail(invitation, link),
    };
  }

  private async sendInvitationMail(invitation: IInvitation, link: string): Promise<boolean> {
    try {
      await this.mailer.send({
        to: invitation.email,
        subject: `You are invited to mentor on ${this.env.APP_NAME}`,
        text: [
          `You have been invited to join ${this.env.APP_NAME} as a mentor.`,
          '',
          `Accept the invitation here: ${link}`,
          '',
          `The link works once and expires on ${invitation.expiresAt.toISOString().slice(0, 10)}. ` +
            'After accepting, publish at least one bookable time within two weeks.',
        ].join('\n'),
      });
      return true;
    } catch (error) {
      // The body carries a live token, so only the id and the failure are logged.
      this.logger.warn(
        { err: error, invitationId: invitation.id },
        'invitation email could not be sent; the operator must deliver the link by hand',
      );
      return false;
    }
  }

  /**
   * The D18 stop rule, recomputed from rows.
   *
   * The **test batch** is the lowest-numbered batch holding at least 20 invitations (Q2) —
   * a designation that cannot be undone, because rows are never deleted and revokes keep
   * their seat. It is **decided** once no row can change the count: every invitation is
   * revoked, expired unaccepted, or accepted with a final publish verdict. Invitations are
   * stopped iff the test batch is decided, has fewer than 5 publishers, and nobody has
   * recorded a resume (`resumedAt`, set by hand under R18). It never blocks acceptance,
   * revoke or resend of invitations already sent.
   */
  async invitationsStopped(now = this.clock.now(), em: EntityManager = this.em): Promise<InvitationsStop> {
    const notStopped: InvitationsStop = { stopped: false, required: D18_REQUIRED_PUBLISHERS };
    const testBatch = await this.testBatch(em);
    if (testBatch === undefined) return notStopped;

    const { rows, verdicts } = await this.verdictsFor(em, testBatch.id, now);
    const publishers = verdicts.filter((verdict) => verdict === 'yes').length;
    const decided = rows.every((row, index) => isDecided(row, verdicts[index] ?? null, now));
    return {
      stopped: decided && publishers < D18_REQUIRED_PUBLISHERS && testBatch.resumedAt == null,
      batchNumber: testBatch.number,
      publishers,
      required: D18_REQUIRED_PUBLISHERS,
    };
  }

  /**
   * One batch's two-week publish report (D18). Operator-only. Rows are in creation order;
   * `published` is judged against the `publishDueAt` snapshot the mentor was shown.
   */
  async report(batchId: string, now = this.clock.now()): Promise<BatchReport> {
    await this.requireOperator();
    const batch = await this.em.findOne(InvitationBatch, { id: batchId });
    if (batch === null) {
      throw new NotFoundError(BATCH_NOT_FOUND_MESSAGE);
    }
    const { rows, verdicts } = await this.verdictsFor(this.em, batch.id, now);
    return {
      batch: { id: batch.id, number: batch.number },
      rows: rows.map((row, index) => ({
        id: row.id,
        email: row.email,
        stackTags: row.stackTags as StackTag[],
        state: stateOf(row, now),
        acceptedAt: row.acceptedAt?.toISOString() ?? null,
        publishDueAt: row.publishDueAt?.toISOString() ?? null,
        published: verdicts[index] ?? null,
      })),
      counts: countsOf(rows, verdicts),
    };
  }

  /** Every batch, newest first, with its count line — and the D18 stop. Operator-only. */
  async listBatches(now = this.clock.now()): Promise<BatchOverview> {
    await this.requireOperator();
    const batches = await this.em.find(
      InvitationBatch,
      {},
      { populate: ['openedBy'], orderBy: { number: 'desc' } },
    );
    const summaries: BatchSummary[] = [];
    for (const batch of batches) {
      const { rows, verdicts } = await this.verdictsFor(this.em, batch.id, now);
      summaries.push({
        id: batch.id,
        number: batch.number,
        openedAt: batch.createdAt.toISOString(),
        openedBy: batch.openedBy?.displayName ?? null,
        resumedAt: batch.resumedAt?.toISOString() ?? null,
        counts: countsOf(rows, verdicts),
      });
    }
    return { batches: summaries, stop: await this.invitationsStopped(now) };
  }

  /** A batch's rows in creation order, each with its publish verdict. */
  private async verdictsFor(
    em: EntityManager,
    batchId: string,
    now: Date,
  ): Promise<{ rows: IInvitation[]; verdicts: (PublishVerdict | null)[] }> {
    const rows = await em.find(Invitation, { batch: batchId }, { orderBy: { createdAt: 'asc' } });
    const slotTimes = await this.slotTimes(em, rows);
    const verdicts = rows.map((row) =>
      publishVerdict(row, slotTimes.get(relationId(row.acceptedBy) ?? ''), now),
    );
    return { rows, verdicts };
  }

  /** The D18 test batch: the lowest-numbered batch holding at least 20 invitations (Q2). */
  private async testBatch(em: EntityManager): Promise<IInvitationBatch | undefined> {
    const batches = await em.find(InvitationBatch, {}, { orderBy: { number: 'asc' } });
    for (const batch of batches) {
      if ((await em.count(Invitation, { batch: batch.id })) >= INVITATION_BATCH_SIZE) {
        return batch;
      }
    }
    return undefined;
  }

  /** Every slot creation instant per accepted user, oldest first, in one query. */
  private async slotTimes(
    em: EntityManager,
    rows: readonly IInvitation[],
  ): Promise<Map<string, Date[]>> {
    const userIds = [
      ...new Set(rows.map((row) => relationId(row.acceptedBy)).filter((id) => id !== null)),
    ];
    const times = new Map<string, Date[]>();
    if (userIds.length === 0) return times;
    const slots = await em.find(
      Slot,
      { mentorProfile: { user: { $in: userIds } } },
      { populate: ['mentorProfile'], orderBy: { createdAt: 'asc' } },
    );
    for (const slot of slots) {
      const userId = relationId(slot.mentorProfile.user) as string;
      times.set(userId, [...(times.get(userId) ?? []), slot.createdAt]);
    }
    return times;
  }

  async lookup(token: string, now = this.clock.now()): Promise<InvitationPublicDto> {
    const invitation = await this.em.findOne(Invitation, {
      tokenHash: this.tokenService.hashToken(token),
    });
    if (invitation === null || !isUsable(invitation, now)) {
      throw invalidInvitation();
    }
    return {
      email: invitation.email,
      stackTags: invitation.stackTags as StackTag[],
      expiresAt: invitation.expiresAt.toISOString(),
    };
  }

  async viewer(): Promise<InvitationViewer | null> {
    const session = await this.session;
    if (session === null) {
      return null;
    }
    const loaded = await this.em.findOne(User, { id: session.userId });
    if (loaded === null) {
      return null;
    }
    return {
      email: loaded.email,
      displayName: loaded.displayName,
      emailVerified: loaded.emailVerifiedAt != null,
    };
  }

  async accept(token: string, now = this.clock.now()): Promise<AcceptedInvitation> {
    const session = await this.session;
    if (session === null) {
      throw new UnauthorizedError();
    }

    const tokenHash = this.tokenService.hashToken(token);
    const outcome = await this.em.transactional<AcceptanceCommit>(async (tx) => {
      // The user lock is deliberately first. Different historical tokens for the same
      // person therefore serialize role, profile and first-deadline effects.
      const user = await tx.findOne(
        User,
        { id: session.userId },
        { populate: ['mentorProfile'], lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      if (user === null) {
        throw new UnauthorizedError();
      }

      const invitation = await tx.findOne(
        Invitation,
        { tokenHash },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      if (invitation === null || !isUsable(invitation, now)) {
        throw invalidInvitation();
      }

      if (
        user.emailVerifiedAt == null ||
        normalizeEmail(user.email) !== normalizeEmail(invitation.email)
      ) {
        throw new ForbiddenError(
          'Sign in with the verified email address this invitation was sent to.',
        );
      }

      const publishDueAt = addDays(now, this.env.MENTOR_PUBLISH_WINDOW_DAYS);
      const roleGrant = this.userService.stageRoleGrant(user, 'mentor');
      let profile = user.mentorProfile;
      if (profile == null) {
        profile = tx.create(MentorProfile, {
          user,
          headline: '',
          yearsOfExperience: 0,
          initialPublishDueAt: publishDueAt,
        });
        tx.persist(profile);
        user.mentorProfile = profile;
      } else if (profile.initialPublishDueAt == null) {
        profile.initialPublishDueAt = publishDueAt;
      }

      invitation.acceptedAt = now;
      invitation.acceptedBy = user;
      invitation.publishDueAt = publishDueAt;
      await tx.flush();

      return {
        invitationId: invitation.id,
        userId: user.id,
        roles: roleGrant.roles,
        sessionVersion: roleGrant.sessionVersion,
        publishDueAt: publishDueAt.toISOString(),
        rolesChange: roleGrant.change,
      };
    });

    // Both events are post-commit. A failed flush or rollback must never announce a
    // mentor grant that did not happen.
    await this.userService.announceStagedRoleChange(outcome.rolesChange);
    await this.eventBus.emit('invitations.invitation.accepted', {
      invitationId: outcome.invitationId,
      userId: outcome.userId,
      publishDueAt: outcome.publishDueAt,
    });

    return {
      userId: outcome.userId,
      roles: outcome.roles,
      sessionVersion: outcome.sessionVersion,
      publishDueAt: outcome.publishDueAt,
    };
  }

  async revoke(id: string, now = this.clock.now()): Promise<{ id: string }> {
    return this.em.transactional(async (tx) => {
      const invitation = await tx.findOne(
        Invitation,
        { id },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      if (invitation === null) {
        throw new NotFoundError('No such invitation.');
      }
      if (!isPending(invitation)) {
        throw new ConflictError('Only a pending invitation can be revoked.');
      }
      invitation.revokedAt = now;
      await tx.flush();
      return { id: invitation.id };
    });
  }

  async resend(id: string, now = this.clock.now()): Promise<ResentInvitation> {
    const pair = this.tokenService.mintOpaqueToken();
    const expiresAt = addDays(now, this.env.INVITATION_TTL_DAYS);
    const invitation = await this.em.transactional(async (tx) => {
      const pending = await tx.findOne(
        Invitation,
        { id },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      if (pending === null) {
        throw new NotFoundError('No such invitation.');
      }
      if (!isPending(pending)) {
        throw new ConflictError('Only a pending invitation can be resent.');
      }
      if (pending.expiresAt.getTime() <= now.getTime()) {
        // An expired row of the D18 test batch is a recorded non-publisher; resending it
        // would turn a decided batch undecided again and lift the stop (E05-S01 review).
        const testBatch = await this.testBatch(tx);
        if (testBatch !== undefined && relationId(pending.batch) === testBatch.id) {
          throw new ConflictError(TEST_BATCH_RESEND_MESSAGE);
        }
      }
      pending.tokenHash = pair.tokenHash;
      pending.expiresAt = expiresAt;
      await tx.flush();
      return pending;
    });
    return {
      id: invitation.id,
      link: new URL(`/invitation/${pair.token}`, this.env.APP_URL).toString(),
      expiresAt: invitation.expiresAt.toISOString(),
    };
  }

  async onboarding(): Promise<{ initialPublishDueAt: string | null }> {
    const session = await this.session;
    if (session === null) {
      throw new UnauthorizedError();
    }
    requireRole(session, 'mentor');
    const profile = await this.em.findOne(MentorProfile, { user: session.userId });
    return {
      initialPublishDueAt: profile?.initialPublishDueAt?.toISOString() ?? null,
    };
  }
}

export { INVALID_INVITATION_MESSAGE };
