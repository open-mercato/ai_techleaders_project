import { describe, expect, it, vi } from 'vitest';
import {
  Invitation,
  InvitationBatch,
  LockMode,
  Slot,
  UniqueConstraintViolationException,
  User,
  type EntityManager,
  type IInvitation,
  type IInvitationBatch,
  type IUser,
} from '@devmentor/db';
import type { AppEnv } from '../../config/env';
import type { Session } from '../../http/auth';
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from '../../http/errors';
import type { TokenService } from '../auth/token.service';
import type { UserService } from '../auth/user.service';
import {
  BATCH_FULL_MESSAGE,
  BATCH_ZERO_CLOSED_MESSAGE,
  TEST_BATCH_RESEND_MESSAGE,
  D18_REQUIRED_PUBLISHERS,
  INVITATION_BATCH_SIZE,
  INVITATIONS_STOPPED_MESSAGE,
  InvitationService,
} from './invitation.service';

/**
 * The batch half of `InvitationService` (E05-S01): `openBatch`, `createInBatch`, and the
 * D18 stop rule. An in-memory world stands in for the database, so each test states the
 * rows it cares about rather than a sequence of mocked query results.
 */

const NOW = new Date('2026-10-08T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const OPERATOR: Session = { userId: 'operator-1', roles: ['operator'] };

interface SlotRow {
  userId: string;
  createdAt: Date;
  /** Shape the relation as MikroORM may: a loaded entity or a bare key. */
  asObject?: boolean;
}

interface World {
  batches: IInvitationBatch[];
  rows: IInvitation[];
  slots: SlotRow[];
  users: IUser[];
}

let sequence = 0;
const nextId = (prefix: string) => `${prefix}-${(sequence += 1)}`;

function batch(number: number, overrides: Partial<IInvitationBatch> = {}): IInvitationBatch {
  return {
    id: `batch-${number}`,
    number,
    openedBy: null,
    resumedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  } as IInvitationBatch;
}

function row(batchId: string, overrides: Partial<IInvitation> = {}): IInvitation {
  return {
    id: nextId('inv'),
    email: `${nextId('person')}@example.com`,
    tokenHash: 'a'.repeat(64),
    stackTags: ['TypeScript'],
    expiresAt: new Date(NOW.getTime() + 7 * DAY),
    acceptedAt: null,
    acceptedBy: null,
    publishDueAt: null,
    revokedAt: null,
    batch: batchId,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  } as unknown as IInvitation;
}

/** An accepted invitation whose mentor had until `dueOffsetDays` from NOW to publish. */
function accepted(batchId: string, userId: string, dueOffsetDays: number): IInvitation {
  return row(batchId, {
    acceptedAt: new Date(NOW.getTime() - 20 * DAY),
    acceptedBy: { id: userId } as IUser,
    publishDueAt: new Date(NOW.getTime() + dueOffsetDays * DAY),
  });
}

const expired = (batchId: string) =>
  row(batchId, { expiresAt: new Date(NOW.getTime() - DAY) });
const revoked = (batchId: string) => row(batchId, { revokedAt: NOW });

function batchIdOf(value: unknown): string {
  return typeof value === 'string' ? value : (value as { id: string }).id;
}

function makeService(world: World, session: Session | null = OPERATOR) {
  const em = {
    find: vi.fn(
      async (
        entity: unknown,
        where: Record<string, unknown>,
        options?: { orderBy?: { number?: string }; limit?: number },
      ) => {
      if (entity === InvitationBatch) {
        const direction = options?.orderBy?.number === 'desc' ? -1 : 1;
        const sorted = [...world.batches].sort((a, b) => direction * (a.number - b.number));
        return sorted.slice(0, options?.limit ?? sorted.length);
      }
      if (entity === Invitation) {
        return world.rows.filter((r) => batchIdOf(r.batch) === where.batch);
      }
      if (entity === Slot) {
        const ids = (where as { mentorProfile: { user: { $in: string[] } } }).mentorProfile.user.$in;
        return world.slots
          .filter((slot) => ids.includes(slot.userId))
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
          .map((slot) => ({
            createdAt: slot.createdAt,
            mentorProfile: { user: slot.asObject ? { id: slot.userId } : slot.userId },
          }));
      }
      throw new Error('unexpected find');
      },
    ),
    count: vi.fn(async (_entity: unknown, where: { batch: string }) =>
      world.rows.filter((r) => batchIdOf(r.batch) === where.batch).length,
    ),
    findOne: vi.fn(async (entity: unknown, where: Record<string, unknown>) => {
      if (entity === InvitationBatch) {
        // MikroORM refuses `findOne` with an empty `where` at runtime; so does this fake.
        if (!('id' in where)) throw new Error("You cannot call 'EntityManager.findOne()' with empty 'where' parameter");
        return world.batches.find((b) => b.id === where.id) ?? null;
      }
      if (entity === User) return world.users.find((u) => u.email === where.email) ?? null;
      if (entity === Invitation) {
        if ('id' in where) return world.rows.find((r) => r.id === where.id) ?? null;
        return (
          world.rows.find(
            (r) => r.email === where.email && r.acceptedAt == null && r.revokedAt == null,
          ) ?? null
        );
      }
      throw new Error('unexpected findOne');
    }),
    create: vi.fn((entity: unknown, data: Record<string, unknown>) => {
      const created = { id: nextId('created'), createdAt: NOW, updatedAt: NOW, ...data };
      if (entity === Invitation) world.rows.push(created as unknown as IInvitation);
      if (entity === InvitationBatch) world.batches.push(created as unknown as IInvitationBatch);
      return created;
    }),
    persist: vi.fn(),
    flush: vi.fn().mockResolvedValue(undefined),
    transactional: vi.fn(async (run: (tx: unknown) => unknown) => run(em)),
  };
  const mailer = { send: vi.fn().mockResolvedValue(undefined) };
  const logger = { warn: vi.fn() };
  const service = new InvitationService({
    em: em as unknown as EntityManager,
    env: {
      APP_URL: 'https://devmentor.test',
      APP_NAME: 'DevMentor',
      INVITATION_TTL_DAYS: 14,
      MENTOR_PUBLISH_WINDOW_DAYS: 14,
    } as AppEnv,
    clock: { now: () => NOW },
    tokenService: {
      mintOpaqueToken: vi.fn(() => ({ token: 'raw-token', tokenHash: 'b'.repeat(64) })),
    } as unknown as TokenService,
    userService: {} as UserService,
    eventBus: {} as never,
    mailer,
    logger: logger as never,
    session: Promise.resolve(session),
  });
  return { service, em, mailer, logger };
}

function world(overrides: Partial<World> = {}): World {
  return { batches: [], rows: [], slots: [], users: [], ...overrides };
}

/** A full test batch: `publishers` published in time, the rest decided non-publishers. */
function decidedBatch(batchId: string, publishers: number): { rows: IInvitation[]; slots: SlotRow[] } {
  const rows: IInvitation[] = [];
  const slots: SlotRow[] = [];
  for (let index = 0; index < INVITATION_BATCH_SIZE; index += 1) {
    if (index < publishers) {
      const userId = `publisher-${batchId}-${index}`;
      rows.push(accepted(batchId, userId, -1));
      slots.push({ userId, createdAt: new Date(NOW.getTime() - 5 * DAY) });
    } else {
      rows.push(expired(batchId));
    }
  }
  return { rows, slots };
}

function uniqueViolation(constraint?: string): UniqueConstraintViolationException {
  const error = Object.create(UniqueConstraintViolationException.prototype) as
    UniqueConstraintViolationException & { constraint?: string };
  if (constraint !== undefined) error.constraint = constraint;
  return error;
}

describe('InvitationService.openBatch', () => {
  it('requires a signed-in operator', async () => {
    await expect(makeService(world(), null).service.openBatch(NOW)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
    await expect(
      makeService(world(), { userId: 'mentor-1', roles: ['mentor'] }).service.openBatch(NOW),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('numbers the first in-product batch 1, after batch 0 too, and attributes the opener', async () => {
    const empty = makeService(world());
    await expect(empty.service.openBatch()).resolves.toMatchObject({ number: 1 });
    expect(empty.em.create).toHaveBeenCalledWith(InvitationBatch, {
      number: 1,
      openedBy: 'operator-1',
    });
    expect(empty.em.flush).toHaveBeenCalledOnce();

    const backfilled = makeService(world({ batches: [batch(0)] }));
    await expect(backfilled.service.openBatch(NOW)).resolves.toMatchObject({ number: 1 });
  });

  it('opens max + 1 once the newest batch is full, and returns its id', async () => {
    const full = Array.from({ length: INVITATION_BATCH_SIZE }, () => row('batch-2'));
    const { service, em } = makeService(world({ batches: [batch(2), batch(1)], rows: full }));
    const opened = await service.openBatch(NOW);
    expect(opened.number).toBe(3);
    expect(opened.id).toMatch(/^created-/);
    // Regression: reads the newest batch with `find` + `limit`, never an empty-`where` findOne.
    expect(em.find).toHaveBeenCalledWith(
      InvitationBatch,
      {},
      { orderBy: { number: 'desc' }, limit: 1 },
    );
  });

  it('refuses while the newest in-product batch still has a free seat (batches fill in order)', async () => {
    const rows = Array.from({ length: INVITATION_BATCH_SIZE - 1 }, () => row('batch-1'));
    const { service, em } = makeService(world({ batches: [batch(1)], rows }));
    await expect(service.openBatch(NOW)).rejects.toThrow(
      'Batch 1 still has free places. Fill it before opening the next batch.',
    );
    expect(em.create).not.toHaveBeenCalled();
  });

  it('refuses while the D18 stop holds, because opening is preparing more invitations', async () => {
    const full = decidedBatch('batch-1', 4);
    const { service, em } = makeService(world({ batches: [batch(1)], ...full }));
    await expect(service.openBatch(NOW)).rejects.toThrow(INVITATIONS_STOPPED_MESSAGE);
    expect(em.create).not.toHaveBeenCalled();
  });

  it('turns a lost race for the next number into a conflict and rethrows anything else', async () => {
    const raced = makeService(world());
    raced.em.flush.mockRejectedValueOnce(uniqueViolation('invitation_batches_number_unique'));
    await expect(raced.service.openBatch(NOW)).rejects.toThrow('opened at the same time');

    const broken = makeService(world());
    broken.em.flush.mockRejectedValueOnce(new Error('database down'));
    await expect(broken.service.openBatch(NOW)).rejects.toThrow('database down');
  });
});

describe('InvitationService.createInBatch', () => {
  const input = { email: '  Ada@Example.COM ', stackTags: ['TypeScript', 'React'] as const };

  it('requires a signed-in operator before touching the database', async () => {
    const anonymous = makeService(world({ batches: [batch(1)] }), null);
    await expect(anonymous.service.createInBatch('batch-1', input, NOW)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
    const mentor = makeService(world({ batches: [batch(1)] }), { userId: 'm', roles: ['mentor'] });
    await expect(mentor.service.createInBatch('batch-1', input, NOW)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(anonymous.em.transactional).not.toHaveBeenCalled();
    expect(mentor.em.transactional).not.toHaveBeenCalled();
  });

  it('refuses the backfilled batch 0, so by-hand rows can never be topped up into the test batch', async () => {
    const { service, em } = makeService(world({ batches: [batch(0)], rows: [row('batch-0')] }));
    await expect(service.createInBatch('batch-0', input, NOW)).rejects.toThrow(
      BATCH_ZERO_CLOSED_MESSAGE,
    );
    expect(em.create).not.toHaveBeenCalled();
  });

  it('refuses any batch but the newest, so an older batch cannot take over the D18 test', async () => {
    const { service, em } = makeService(world({ batches: [batch(1), batch(2)] }));
    await expect(service.createInBatch('batch-1', input, NOW)).rejects.toThrow(
      'Invite into the newest batch, Batch 2.',
    );
    expect(em.create).not.toHaveBeenCalled();
  });

  it('refuses an unknown batch', async () => {
    const { service } = makeService(world());
    await expect(service.createInBatch('nope', input)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('locks the batch row before counting its seats, so racing creates serialize', async () => {
    const { service, em } = makeService(world({ batches: [batch(1)] }));
    await service.createInBatch('batch-1', input, NOW);
    expect(em.findOne).toHaveBeenNthCalledWith(
      1,
      InvitationBatch,
      { id: 'batch-1' },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    );
    const lockOrder = em.findOne.mock.invocationCallOrder[0]!;
    expect(em.count.mock.invocationCallOrder[0]).toBeGreaterThan(lockOrder);
  });

  it('creates the normalized, tagged invitation in the batch and returns the link once', async () => {
    const w = world({ batches: [batch(1)] });
    const { service, em, mailer } = makeService(w);
    await expect(service.createInBatch('batch-1', input, NOW)).resolves.toEqual({
      id: expect.stringMatching(/^created-/),
      email: 'ada@example.com',
      link: 'https://devmentor.test/invitation/raw-token',
      expiresAt: '2026-10-22T12:00:00.000Z',
      emailSent: true,
    });
    expect(em.create).toHaveBeenCalledWith(Invitation, {
      email: 'ada@example.com',
      tokenHash: 'b'.repeat(64),
      stackTags: ['TypeScript', 'React'],
      expiresAt: new Date('2026-10-22T12:00:00.000Z'),
      batch: w.batches[0],
    });
    expect(mailer.send).toHaveBeenCalledExactlyOnceWith({
      to: 'ada@example.com',
      subject: 'You are invited to mentor on DevMentor',
      text: expect.stringContaining('https://devmentor.test/invitation/raw-token'),
    });
    expect(mailer.send.mock.calls[0]![0].text).toContain('2026-10-22');
  });

  it('uses the clock when no instant is passed', async () => {
    const { service } = makeService(world({ batches: [batch(1)] }));
    await expect(service.createInBatch('batch-1', input)).resolves.toMatchObject({
      expiresAt: '2026-10-22T12:00:00.000Z',
    });
  });

  it('fills the 20th seat and refuses the 21st, with revoked rows keeping their seat', async () => {
    const rows = Array.from({ length: INVITATION_BATCH_SIZE - 1 }, (_, index) =>
      index < 3 ? revoked('batch-1') : row('batch-1'),
    );
    const w = world({ batches: [batch(1)], rows });
    const { service } = makeService(w);
    await expect(service.createInBatch('batch-1', input, NOW)).resolves.toMatchObject({
      emailSent: true,
    });
    const error = await service
      .createInBatch('batch-1', { email: 'grace@example.com', stackTags: ['Python'] }, NOW)
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ConflictError);
    expect((error as Error).message).toBe(BATCH_FULL_MESSAGE);
    expect(w.rows).toHaveLength(INVITATION_BATCH_SIZE);
  });

  it('refuses every create while invitations are stopped', async () => {
    const full = decidedBatch('batch-1', 0);
    const { service, em } = makeService(world({ batches: [batch(1), batch(2)], ...full }));
    await expect(service.createInBatch('batch-2', input, NOW)).rejects.toThrow(
      INVITATIONS_STOPPED_MESSAGE,
    );
    expect(em.create).not.toHaveBeenCalled();
  });

  it('keeps the E02-S01 per-person rules: an existing mentor and a pending address', async () => {
    const mentor = makeService(
      world({
        batches: [batch(1)],
        users: [{ email: 'ada@example.com', roles: ['mentee', 'mentor'] } as IUser],
      }),
    );
    await expect(mentor.service.createInBatch('batch-1', input, NOW)).rejects.toThrow(
      'already a mentor',
    );

    const mentee = makeService(
      world({
        batches: [batch(1)],
        users: [{ email: 'ada@example.com', roles: ['mentee'] } as IUser],
        rows: [row('batch-1', { email: 'ada@example.com', expiresAt: new Date(0) })],
      }),
    );
    await expect(mentee.service.createInBatch('batch-1', input, NOW)).rejects.toThrow(
      'unresolved invitation',
    );
  });

  it('maps only the pending-email race to the same conflict', async () => {
    const h = makeService(world({ batches: [batch(1)] }));
    h.em.transactional.mockRejectedValueOnce(uniqueViolation('invitations_pending_email_unique'));
    await expect(h.service.createInBatch('batch-1', input, NOW)).rejects.toThrow(
      'unresolved invitation',
    );
    h.em.transactional.mockRejectedValueOnce(uniqueViolation('invitations_token_hash_unique'));
    await expect(h.service.createInBatch('batch-1', input, NOW)).rejects.toBeInstanceOf(
      UniqueConstraintViolationException,
    );
    h.em.transactional.mockRejectedValueOnce(uniqueViolation());
    await expect(h.service.createInBatch('batch-1', input, NOW)).rejects.toBeInstanceOf(
      UniqueConstraintViolationException,
    );
    h.em.transactional.mockRejectedValueOnce(new Error('plain failure'));
    await expect(h.service.createInBatch('batch-1', input, NOW)).rejects.toThrow('plain failure');
    expect(h.mailer.send).not.toHaveBeenCalled();
  });

  it('keeps the invitation when the mail is refused and logs no link', async () => {
    const w = world({ batches: [batch(1)] });
    const { service, mailer, logger } = makeService(w);
    const failure = new Error('mail provider down');
    mailer.send.mockRejectedValueOnce(failure);
    const created = await service.createInBatch('batch-1', input, NOW);
    expect(created.emailSent).toBe(false);
    expect(created.link).toBe('https://devmentor.test/invitation/raw-token');
    expect(w.rows).toHaveLength(1);
    expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
      { err: failure, invitationId: created.id },
      expect.stringContaining('deliver the link by hand'),
    );
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain('raw-token');
  });
});

describe('InvitationService.invitationsStopped (D18)', () => {
  const stop = (w: World) => makeService(w).service.invitationsStopped(NOW);

  it('is not stopped while no batch has reached 20', async () => {
    const rows = Array.from({ length: INVITATION_BATCH_SIZE - 1 }, () => expired('batch-1'));
    await expect(stop(world())).resolves.toEqual({ stopped: false, required: 5 });
    await expect(stop(world({ batches: [batch(1)], rows }))).resolves.toEqual({
      stopped: false,
      required: 5,
    });
  });

  it('uses the clock by default', async () => {
    const full = decidedBatch('batch-1', 4);
    await expect(
      makeService(world({ batches: [batch(1)], ...full })).service.invitationsStopped(),
    ).resolves.toMatchObject({ stopped: true });
  });

  it('stops on a decided first batch of 20 with 4 publishers, and names it', async () => {
    const full = decidedBatch('batch-1', 4);
    await expect(stop(world({ batches: [batch(1)], ...full }))).resolves.toEqual({
      stopped: true,
      batchNumber: 1,
      publishers: 4,
      required: 5,
    });
  });

  it('never stops with 5 publishers', async () => {
    const full = decidedBatch('batch-1', 5);
    await expect(stop(world({ batches: [batch(1)], ...full }))).resolves.toMatchObject({
      stopped: false,
      batchNumber: 1,
      publishers: 5,
    });
  });

  it('waits while one invitation is still pending and unexpired', async () => {
    const full = decidedBatch('batch-1', 0);
    full.rows[19] = row('batch-1');
    await expect(stop(world({ batches: [batch(1)], ...full }))).resolves.toMatchObject({
      stopped: false,
      publishers: 0,
    });
  });

  it('waits while an accepted mentor is still inside their publish window', async () => {
    const full = decidedBatch('batch-1', 0);
    full.rows[19] = accepted('batch-1', 'still-time', 3);
    await expect(stop(world({ batches: [batch(1)], ...full }))).resolves.toMatchObject({
      stopped: false,
    });
  });

  it('is lifted for good by a recorded resume', async () => {
    const full = decidedBatch('batch-1', 0);
    await expect(
      stop(world({ batches: [batch(1, { resumedAt: NOW })], ...full })),
    ).resolves.toMatchObject({ stopped: false, batchNumber: 1, publishers: 0 });
  });

  it('tests backfilled batch 0 when it holds 20, and always the lowest full batch', async () => {
    const zero = decidedBatch('batch-0', 4);
    const one = decidedBatch('batch-1', 9);
    await expect(
      stop(world({ batches: [batch(1), batch(0)], rows: [...one.rows, ...zero.rows], slots: [...zero.slots, ...one.slots] })),
    ).resolves.toMatchObject({ stopped: true, batchNumber: 0, publishers: 4 });
  });

  it('skips a small batch 0 and tests the first in-product batch of 20 (Q2)', async () => {
    const one = decidedBatch('batch-1', 4);
    await expect(
      stop(world({ batches: [batch(0), batch(1)], rows: [expired('batch-0'), ...one.rows], slots: one.slots })),
    ).resolves.toMatchObject({ stopped: true, batchNumber: 1 });
  });

  it('counts a slot created exactly at the due instant, and not one a second later', async () => {
    const onTime = decidedBatch('batch-1', 4);
    const due = new Date(NOW.getTime() - DAY);
    onTime.rows[19] = accepted('batch-1', 'edge', -1);
    onTime.slots.push({ userId: 'edge', createdAt: due, asObject: true });
    await expect(stop(world({ batches: [batch(1)], ...onTime }))).resolves.toMatchObject({
      stopped: false,
      publishers: 5,
    });

    const late = decidedBatch('batch-1', 4);
    late.rows[19] = accepted('batch-1', 'edge', -1);
    late.slots.push({ userId: 'edge', createdAt: new Date(due.getTime() + 1000) });
    await expect(stop(world({ batches: [batch(1)], ...late }))).resolves.toMatchObject({
      stopped: true,
      publishers: 4,
    });
  });

  it('reads only the earliest slot per mentor and ignores slots of nobody in the batch', async () => {
    const full = decidedBatch('batch-1', 4);
    full.rows[19] = accepted('batch-1', 'twice', -1);
    full.slots.push(
      { userId: 'twice', createdAt: new Date(NOW.getTime() + DAY) },
      { userId: 'twice', createdAt: new Date(NOW.getTime() - 3 * DAY) },
      { userId: 'stranger', createdAt: new Date(NOW.getTime() - 9 * DAY) },
    );
    await expect(stop(world({ batches: [batch(1)], ...full }))).resolves.toMatchObject({
      publishers: 5,
    });
  });

  it('treats an accepted mentor with no slot at all as a non-publisher, without crashing', async () => {
    const rows = Array.from({ length: INVITATION_BATCH_SIZE }, (_, index) =>
      accepted('batch-1', `silent-${index}`, -1),
    );
    await expect(stop(world({ batches: [batch(1)], rows }))).resolves.toMatchObject({
      stopped: true,
      publishers: 0,
    });
  });

  it('keeps a full test batch full when rows are revoked: the verdict does not move', async () => {
    const full = decidedBatch('batch-1', 4);
    const before = await stop(world({ batches: [batch(1)], ...full }));
    for (let index = 4; index < 10; index += 1) full.rows[index] = revoked('batch-1');
    const after = await stop(world({ batches: [batch(1)], ...full }));
    expect(after).toEqual(before);
    expect(after).toMatchObject({ stopped: true, batchNumber: 1, publishers: 4 });
  });

  it('does not count a slot published before this acceptance (a re-invited former mentor)', async () => {
    const full = decidedBatch('batch-1', 4);
    full.rows[19] = accepted('batch-1', 'returning', -1);
    // `accepted()` puts acceptance 20 days ago; this slot is from an earlier mentorship.
    full.slots.push({ userId: 'returning', createdAt: new Date(NOW.getTime() - 30 * DAY) });
    await expect(stop(world({ batches: [batch(1)], ...full }))).resolves.toMatchObject({
      stopped: true,
      publishers: 4,
    });
  });

  it('accepts a relation given as a bare key for the accepted user', async () => {
    const full = decidedBatch('batch-1', 4);
    full.rows[19] = { ...accepted('batch-1', 'bare', -1), acceptedBy: 'bare' } as unknown as IInvitation;
    full.slots.push({ userId: 'bare', createdAt: new Date(NOW.getTime() - 4 * DAY) });
    await expect(stop(world({ batches: [batch(1)], ...full }))).resolves.toMatchObject({
      publishers: 5,
    });
  });
});

describe('InvitationService.report', () => {
  it('requires a signed-in operator and a known batch', async () => {
    await expect(makeService(world(), null).service.report('batch-1', NOW)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
    await expect(
      makeService(world(), { userId: 'u', roles: ['mentee'] }).service.report('batch-1', NOW),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(makeService(world()).service.report('missing', NOW)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it('reports every state, the publish verdict of accepted rows, and the count line', async () => {
    const published = accepted('batch-1', 'published', -1);
    const late = accepted('batch-1', 'late', -1);
    const waiting = accepted('batch-1', 'waiting', 2);
    const pending = row('batch-1', { email: 'pending@example.com', stackTags: ['React', 'Python'] });
    const rows = [pending, expired('batch-1'), revoked('batch-1'), published, late, waiting];
    const w = world({
      batches: [batch(1)],
      rows,
      slots: [
        { userId: 'published', createdAt: new Date(NOW.getTime() - 10 * DAY) },
        { userId: 'late', createdAt: new Date(NOW.getTime() + DAY) },
      ],
    });
    const { service, em } = makeService(w);

    const report = await service.report('batch-1', NOW);

    expect(report.batch).toEqual({ id: 'batch-1', number: 1 });
    expect(report.rows.map((r) => [r.state, r.published])).toEqual([
      ['pending', null],
      ['expired', null],
      ['revoked', null],
      ['accepted', 'yes'],
      ['accepted', 'no'],
      ['accepted', 'pending'],
    ]);
    expect(report.rows[0]).toEqual({
      id: pending.id,
      email: 'pending@example.com',
      stackTags: ['React', 'Python'],
      state: 'pending',
      acceptedAt: null,
      publishDueAt: null,
      published: null,
    });
    expect(report.rows[3]).toMatchObject({
      acceptedAt: published.acceptedAt!.toISOString(),
      publishDueAt: published.publishDueAt!.toISOString(),
    });
    expect(report.counts).toEqual({ sent: 6, accepted: 3, published: 1 });
    expect(JSON.stringify(report)).not.toContain('tokenHash');
    expect(em.find).toHaveBeenCalledWith(
      Invitation,
      { batch: 'batch-1' },
      { orderBy: { createdAt: 'asc' } },
    );
  });

  it('uses the clock by default and skips the slot query for a batch nobody accepted', async () => {
    const { service, em } = makeService(world({ batches: [batch(2)], rows: [row('batch-2')] }));
    await expect(service.report('batch-2')).resolves.toMatchObject({
      counts: { sent: 1, accepted: 0, published: 0 },
    });
    expect(em.find).not.toHaveBeenCalledWith(Slot, expect.anything(), expect.anything());
  });
});

describe('InvitationService.listBatches', () => {
  it('requires a signed-in operator', async () => {
    await expect(makeService(world(), null).service.listBatches(NOW)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it('lists batches newest first with opener, resume and counts, plus the stop', async () => {
    const zero = batch(0, { createdAt: new Date('2026-09-01T00:00:00.000Z') });
    const one = batch(1, {
      openedBy: { displayName: 'Founder A' } as IUser,
      resumedAt: new Date('2026-10-01T00:00:00.000Z'),
    });
    const full = decidedBatch('batch-1', 2);
    const { service } = makeService(
      world({ batches: [zero, one], rows: [expired('batch-0'), ...full.rows], slots: full.slots }),
    );

    const overview = await service.listBatches(NOW);

    expect(overview.batches).toEqual([
      {
        id: 'batch-1',
        number: 1,
        openedAt: NOW.toISOString(),
        openedBy: 'Founder A',
        resumedAt: '2026-10-01T00:00:00.000Z',
        counts: { sent: 20, accepted: 2, published: 2 },
      },
      {
        id: 'batch-0',
        number: 0,
        openedAt: '2026-09-01T00:00:00.000Z',
        openedBy: null,
        resumedAt: null,
        counts: { sent: 1, accepted: 0, published: 0 },
      },
    ]);
    // Resumed: the test batch is still named, but nothing is stopped.
    expect(overview.stop).toEqual({
      stopped: false,
      batchNumber: 1,
      publishers: 2,
      required: D18_REQUIRED_PUBLISHERS,
    });
  });

  it('uses the clock by default and returns an empty overview with no batches', async () => {
    await expect(makeService(world()).service.listBatches()).resolves.toEqual({
      batches: [],
      stop: { stopped: false, required: D18_REQUIRED_PUBLISHERS },
    });
  });
});

describe('InvitationService.resend inside batches', () => {
  it('refuses an expired invitation of the D18 test batch: its result is recorded', async () => {
    const full = decidedBatch('batch-1', 0);
    const target = full.rows[19]!;
    const w = world({ batches: [batch(1)], ...full });
    const { service } = makeService(w);
    await expect(service.resend(target.id, NOW)).rejects.toThrow(TEST_BATCH_RESEND_MESSAGE);
    expect(target.tokenHash).toBe('a'.repeat(64));
  });

  it('still resends an unexpired row of the test batch, and an expired row of another batch', async () => {
    const full = decidedBatch('batch-1', 0);
    const live = row('batch-1');
    full.rows[19] = live;
    const other = expired('batch-2');
    const { service } = makeService(
      world({ batches: [batch(1), batch(2)], rows: [...full.rows, other], slots: full.slots }),
    );
    await expect(service.resend(live.id, NOW)).resolves.toMatchObject({ id: live.id });
    await expect(service.resend(other.id, NOW)).resolves.toMatchObject({ id: other.id });
  });
});
