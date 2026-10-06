import { EventBus, TextSessionService, type Clock, type Logger } from '@devmentor/core';
import {
  Booking,
  LockMode,
  MikroORM,
  SessionNote,
  User,
  entities,
  type EntityManager,
} from '@devmentor/db';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { resetTextSessions, seedTextSessions } from './fixtures/session';

const clock: Clock = { now: () => new Date() };
const logger = { info: () => undefined, error: () => undefined } as unknown as Logger;

describe('answer freeze PostgreSQL concurrency', () => {
  let orm: MikroORM;
  let bookingId: string;
  let noteId: string;
  let mentorId: string;

  beforeAll(async () => {
    const databaseUrl = inject('integrationDatabaseUrl');
    bookingId = (await seedTextSessions(databaseUrl)).endedBookingId;
    orm = await MikroORM.init({ clientUrl: databaseUrl, entities, pool: { min: 0, max: 5 } });
    await orm.connect();
    const em = orm.em.fork();
    mentorId = (await em.findOneOrFail(User, { email: 'mock-mentor@devmentor.test' })).id;
    const note = em.create(SessionNote, {
      booking: em.getReference(Booking, bookingId),
      version: 1,
      body: 'Recap of the session.',
      status: 'awaiting_approval',
      sentAt: new Date(),
    });
    await em.flush();
    noteId = note.id;
  });

  afterAll(async () => {
    if (orm) await orm.close(true);
    await resetTextSessions(inject('integrationDatabaseUrl'));
  });

  /** Wait until PostgreSQL, rather than a timer, proves the answer write is queued behind a lock. */
  async function waitForBlockedQuery(fragment: string): Promise<void> {
    const deadline = Date.now() + 10_000;
    const em = orm.em.fork();
    while (Date.now() < deadline) {
      const rows = await em.execute<Array<{ query: string }>>(
        `select query from pg_stat_activity
          where datname = current_database()
            and cardinality(pg_blocking_pids(pid)) > 0
            and lower(query) like ?`,
        [`%${fragment}%`],
      );
      if (rows.length > 0) return;
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    throw new Error(`Timed out waiting for a blocked query matching ${fragment}`);
  }

  it('refuses an answer replacement that races an approval it cannot see yet', async () => {
    // The mentee's approval, caught between its UPDATE and its COMMIT.
    const approval: EntityManager = orm.em.fork();
    await approval.begin();
    const locked = await approval.findOneOrFail(
      SessionNote,
      { id: noteId },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    );
    locked.status = 'approved';
    locked.decidedAt = new Date();
    await approval.flush();

    const service = new TextSessionService({
      em: orm.em.fork(),
      clock,
      eventBus: new EventBus({ logger }),
      session: Promise.resolve({ userId: mentorId, roles: ['mentor'] }),
    });
    const answer = Promise.allSettled([service.postAnswer(bookingId, { body: 'Too late.' })]);
    try {
      await waitForBlockedQuery('session_notes');
    } finally {
      await approval.commit();
    }

    const [result] = await answer;
    expect(result).toMatchObject({ status: 'rejected', reason: { code: 'conflict' } });
    const stored = await orm.em.fork().findOneOrFail(Booking, bookingId);
    expect(stored.writtenAnswer ?? null).toBeNull();
  });
});
