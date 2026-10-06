import { describe, expect, it, vi } from 'vitest';
import {
  Booking,
  LockMode,
  SessionNote,
  UniqueConstraintViolationException,
  type EntityManager,
  type IBooking,
  type IMentorProfile,
  type ISessionNote,
  type IUser,
} from '@devmentor/db';
import type { EventBus } from '../../events/event-bus';
import type { Session } from '../../http/auth';
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from '../../http/errors';
import {
  SESSION_NOT_A_PARTY_MESSAGE,
  SESSION_NOT_FOUND_MESSAGE,
  TextSessionService,
} from '../sessions/text-session.service';
import {
  NOTE_ANSWER_FIRST_MESSAGE,
  NOTE_AWAITING_MESSAGE,
  NOTE_CHANGED_MESSAGE,
  NOTE_DECIDED_MESSAGE,
  NOTE_MENTEE_ONLY_MESSAGE,
  NOTE_MENTOR_ONLY_MESSAGE,
  NOTE_NOT_AWAITING_MESSAGE,
  NOTE_NOTHING_TO_SEND_MESSAGE,
  SessionNoteService,
} from './session-note.service';

const MENTEE_ID = '10000000-0000-4000-8000-000000000001';
const MENTOR_USER_ID = '20000000-0000-4000-8000-000000000002';
const STRANGER_ID = '90000000-0000-4000-8000-000000000009';
const BOOKING_ID = '50000000-0000-4000-8000-000000000001';
const NOW = new Date('2026-09-14T18:00:00.000Z');

const MENTEE = { userId: MENTEE_ID, roles: ['mentee'] } as Session;
const MENTOR = { userId: MENTOR_USER_ID, roles: ['mentor'] } as Session;

function booking(overrides: Partial<IBooking> = {}): IBooking {
  return {
    id: BOOKING_ID,
    status: 'confirmed',
    startsAt: new Date('2026-09-14T16:00:00.000Z'),
    lengthMinutes: 50,
    writtenAnswer: 'Use a transaction.',
    writtenAnswerAt: new Date('2026-09-14T17:00:00.000Z'),
    mentee: { id: MENTEE_ID, displayName: 'Jamie Chen' } as IUser,
    mentorProfile: {
      user: { id: MENTOR_USER_ID, displayName: 'Alex Laurent' } as IUser,
    } as IMentorProfile,
    ...overrides,
  } as IBooking;
}

function note(overrides: Partial<ISessionNote> = {}): ISessionNote {
  return {
    id: 'n1',
    version: 1,
    body: 'Revisit transactions.',
    status: 'draft',
    declineComment: null,
    sentAt: null,
    decidedAt: null,
    updatedAt: new Date('2026-09-14T17:10:00.000Z'),
    ...overrides,
  } as ISessionNote;
}

function makeHarness({
  session = MENTOR,
  stored = booking(),
  versions = [] as ISessionNote[],
  latest = null as ISessionNote | null,
  flushError = null as unknown,
  declinedCount = 1,
}: {
  session?: Session | null;
  stored?: IBooking | null;
  versions?: ISessionNote[];
  latest?: ISessionNote | null;
  flushError?: unknown;
  declinedCount?: number;
} = {}) {
  let created: Record<string, unknown> | null = null;
  const tx = {
    findOne: vi.fn(async () => latest),
    create: vi.fn((_entity: unknown, data: Record<string, unknown>) => {
      created = {
        id: 'created-note',
        sentAt: null,
        decidedAt: null,
        declineComment: null,
        updatedAt: NOW,
        ...data,
      };
      return created;
    }),
    getReference: vi.fn((_entity: unknown, id: string) => ({ ref: id })),
    persist: vi.fn(),
    count: vi.fn(async () => declinedCount),
    flush: vi.fn(async () => {
      if (flushError !== null) throw flushError;
    }),
  };
  const em = {
    findOne: vi.fn(async () => stored),
    find: vi.fn(async (): Promise<unknown[]> => versions),
    transactional: vi.fn(async (work: (inner: typeof tx) => unknown) => work(tx)),
  };
  const eventBus = { emit: vi.fn(async () => undefined) };
  const textSessions = new TextSessionService({
    em: em as unknown as EntityManager,
    clock: { now: () => NOW },
    eventBus: { emit: vi.fn() } as never,
    session: Promise.resolve(session),
  });
  const service = new SessionNoteService({
    em: em as unknown as EntityManager,
    clock: { now: () => NOW },
    eventBus: eventBus as unknown as EventBus,
    textSessionService: textSessions,
    session: Promise.resolve(session),
  });
  return { service, em, tx, eventBus, get created() { return created; } };
}

function unique(constraint: string): UniqueConstraintViolationException {
  const error = new UniqueConstraintViolationException(new Error('duplicate'));
  Object.assign(error, { constraint });
  return error;
}

describe('SessionNoteService.getForParty', () => {
  it('shows the mentor every version, newest first, and lets them draft when the latest is a draft', async () => {
    const draft = note({ id: 'n2', version: 2 });
    const declined = note({
      version: 1,
      status: 'declined',
      declineComment: 'Too vague.',
      sentAt: new Date('2026-09-14T17:30:00.000Z'),
      decidedAt: new Date('2026-09-14T17:45:00.000Z'),
    });
    const { service, em } = makeHarness({ versions: [draft, declined] });

    const view = await service.getForParty(BOOKING_ID);

    expect(view.viewerRole).toBe('mentor');
    expect(view.current?.id).toBe('n2');
    expect(view.history.map((version) => version.version)).toEqual([2, 1]);
    expect(view.declineCount).toBe(1);
    expect(view.canDraft).toBe(true);
    expect(view.history[1]).toEqual({
      id: 'n1',
      version: 1,
      body: 'Revisit transactions.',
      status: 'declined',
      declineComment: 'Too vague.',
      sentAt: '2026-09-14T17:30:00.000Z',
      decidedAt: '2026-09-14T17:45:00.000Z',
      updatedAt: '2026-09-14T17:10:00.000Z',
    });
    expect(em.find).toHaveBeenCalledWith(
      SessionNote,
      { booking: BOOKING_ID },
      { orderBy: { version: 'desc' } },
    );
  });

  it('never asks the database for an unsent draft on the mentee side', async () => {
    const { service, em } = makeHarness({ session: MENTEE, versions: [] });

    const view = await service.getForParty(BOOKING_ID);

    expect(em.find).toHaveBeenCalledWith(
      SessionNote,
      { booking: BOOKING_ID, status: { $ne: 'draft' } },
      { orderBy: { version: 'desc' } },
    );
    expect(view).toEqual({
      current: null,
      history: [],
      declineCount: 0,
      canDraft: false,
      viewerRole: 'mentee',
    });
  });

  it('shows the mentee a sent note and no way to draft one', async () => {
    const sent = note({ status: 'awaiting_approval', sentAt: NOW });
    const { service } = makeHarness({ session: MENTEE, versions: [sent] });

    const view = await service.getForParty(BOOKING_ID);

    expect(view.current?.status).toBe('awaiting_approval');
    expect(view.canDraft).toBe(false);
  });

  it.each([
    { case: 'a version awaits the mentee', versions: [note({ status: 'awaiting_approval', sentAt: NOW })], answered: true },
    { case: 'the written answer is not there yet', versions: [], answered: false },
  ])('does not let the mentor draft when $case', async ({ versions, answered }) => {
    const { service } = makeHarness({
      versions,
      stored: booking({ writtenAnswerAt: answered ? NOW : null }),
    });

    expect((await service.getForParty(BOOKING_ID)).canDraft).toBe(false);
  });

  it('lets the mentor redraft after a decline, and not after an approval', async () => {
    const declined = makeHarness({
      versions: [note({ status: 'declined', declineComment: 'No.', sentAt: NOW })],
    });
    const approved = makeHarness({ versions: [note({ status: 'approved', sentAt: NOW })] });

    expect((await declined.service.getForParty(BOOKING_ID)).canDraft).toBe(true);
    expect((await approved.service.getForParty(BOOKING_ID)).canDraft).toBe(false);
  });

  it('counts declined versions for both parties, and shows the mentee the comment on their own decline', async () => {
    const versions = [
      note({ id: 'n3', version: 3, status: 'awaiting_approval', sentAt: NOW }),
      note({ id: 'n2', version: 2, status: 'declined', declineComment: 'Still vague.', sentAt: NOW }),
      note({ id: 'n1', version: 1, status: 'declined', declineComment: 'Too vague.', sentAt: NOW }),
    ];
    const mentee = await makeHarness({ session: MENTEE, versions }).service.getForParty(BOOKING_ID);

    expect(mentee.declineCount).toBe(2);
    expect(mentee.history[1]?.declineComment).toBe('Still vague.');
  });

  it('lets the mentor start the first draft once the answer exists', async () => {
    const { service } = makeHarness({ versions: [] });

    expect((await service.getForParty(BOOKING_ID)).canDraft).toBe(true);
  });

  it('refuses a stranger with the session wording, and an unconfirmed booking as missing', async () => {
    const stranger = makeHarness({ session: { userId: STRANGER_ID, roles: ['mentee'] } as Session });
    await expect(stranger.service.getForParty(BOOKING_ID)).rejects.toThrow(
      new ForbiddenError(SESSION_NOT_A_PARTY_MESSAGE),
    );
    expect(stranger.em.find).not.toHaveBeenCalled();

    const pending = makeHarness({ stored: booking({ status: 'pending' }) });
    await expect(pending.service.getForParty(BOOKING_ID)).rejects.toThrow(
      new NotFoundError(SESSION_NOT_FOUND_MESSAGE),
    );

    const anonymous = makeHarness({ session: null });
    await expect(anonymous.service.getForParty(BOOKING_ID)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });
});

describe('SessionNoteService.saveDraft', () => {
  it('creates version 1 as a draft when there is none, on a reference to the booking', async () => {
    const harness = makeHarness({ latest: null });

    const dto = await harness.service.saveDraft(BOOKING_ID, { body: 'First thoughts.' });

    expect(harness.tx.getReference).toHaveBeenCalledWith(Booking, BOOKING_ID);
    expect(harness.tx.create).toHaveBeenCalledWith(SessionNote, {
      booking: { ref: BOOKING_ID },
      version: 1,
      body: 'First thoughts.',
      status: 'draft',
    });
    expect(harness.tx.persist).toHaveBeenCalled();
    expect(harness.tx.findOne).toHaveBeenCalledWith(
      SessionNote,
      { booking: BOOKING_ID },
      { orderBy: { version: 'desc' }, lockMode: LockMode.PESSIMISTIC_WRITE },
    );
    expect(dto).toEqual({
      id: 'created-note',
      version: 1,
      body: 'First thoughts.',
      status: 'draft',
      declineComment: null,
      sentAt: null,
      decidedAt: null,
      updatedAt: NOW.toISOString(),
    });
  });

  it('rewrites the draft in place rather than adding a version', async () => {
    const draft = note();
    const harness = makeHarness({ latest: draft });

    const dto = await harness.service.saveDraft(BOOKING_ID, { body: 'Better.' });

    expect(draft.body).toBe('Better.');
    expect(harness.tx.create).not.toHaveBeenCalled();
    expect(harness.tx.flush).toHaveBeenCalledTimes(1);
    expect(dto.body).toBe('Better.');
    expect(dto.version).toBe(1);
  });

  it('refuses the mentee, naming the mentor-only rule', async () => {
    const harness = makeHarness({ session: MENTEE });

    await expect(harness.service.saveDraft(BOOKING_ID, { body: 'x' })).rejects.toThrow(
      new ForbiddenError(NOTE_MENTOR_ONLY_MESSAGE),
    );
    expect(harness.em.transactional).not.toHaveBeenCalled();
  });

  it('refuses a stranger like the transcript does', async () => {
    const harness = makeHarness({ session: { userId: STRANGER_ID, roles: [] } as unknown as Session });

    await expect(harness.service.saveDraft(BOOKING_ID, { body: 'x' })).rejects.toThrow(
      new ForbiddenError(SESSION_NOT_A_PARTY_MESSAGE),
    );
  });

  it('puts the answer first (D05)', async () => {
    const harness = makeHarness({ stored: booking({ writtenAnswerAt: null }) });

    await expect(harness.service.saveDraft(BOOKING_ID, { body: 'x' })).rejects.toThrow(
      new ConflictError(NOTE_ANSWER_FIRST_MESSAGE),
    );
    expect(harness.em.transactional).not.toHaveBeenCalled();
  });

  it('refuses a draft while a version awaits the mentee', async () => {
    const harness = makeHarness({ latest: note({ status: 'awaiting_approval', sentAt: NOW }) });

    await expect(harness.service.saveDraft(BOOKING_ID, { body: 'x' })).rejects.toThrow(
      new ConflictError(NOTE_AWAITING_MESSAGE),
    );
    expect(harness.tx.flush).not.toHaveBeenCalled();
  });

  it('redrafts a declined note as a new version, leaving the refused one untouched', async () => {
    const refused = note({
      version: 2,
      status: 'declined',
      declineComment: 'Too vague.',
      sentAt: NOW,
      body: 'Old text.',
    });
    const harness = makeHarness({ latest: refused });

    const dto = await harness.service.saveDraft(BOOKING_ID, { body: 'New text.' });

    expect(harness.tx.create).toHaveBeenCalledWith(SessionNote, {
      booking: { ref: BOOKING_ID },
      version: 3,
      body: 'New text.',
      status: 'draft',
    });
    expect(dto).toMatchObject({ version: 3, status: 'draft', body: 'New text.' });
    expect(refused.body).toBe('Old text.');
    expect(refused.status).toBe('declined');
  });

  it('does not rewrite an approved version', async () => {
    const harness = makeHarness({ latest: note({ status: 'approved', sentAt: NOW }) });

    await expect(harness.service.saveDraft(BOOKING_ID, { body: 'x' })).rejects.toThrow(
      new ConflictError(NOTE_DECIDED_MESSAGE),
    );
    expect(harness.tx.create).not.toHaveBeenCalled();
  });

  it('turns losing a redraft race into a 409', async () => {
    const harness = makeHarness({
      latest: note({ status: 'declined', declineComment: 'x', sentAt: NOW }),
      flushError: unique('session_notes_booking_version_unique'),
    });

    await expect(harness.service.saveDraft(BOOKING_ID, { body: 'x' })).rejects.toThrow(
      new ConflictError(NOTE_CHANGED_MESSAGE),
    );
  });

  it.each([
    'session_notes_live_booking_unique',
    'session_notes_booking_version_unique',
  ])('turns losing the %s race into a 409 with what happened', async (constraint) => {
    const harness = makeHarness({ latest: null, flushError: unique(constraint) });

    await expect(harness.service.saveDraft(BOOKING_ID, { body: 'x' })).rejects.toThrow(
      new ConflictError(NOTE_CHANGED_MESSAGE),
    );
  });

  it.each([
    { case: 'another constraint', error: unique('session_notes_approved_booking_unique') },
    { case: 'a constraint-less violation', error: new UniqueConstraintViolationException(new Error('x')) },
    { case: 'a different error type', error: new Error('boom') },
    { case: 'a non-error', error: 'boom' },
  ])('rethrows $case instead of calling it a race', async ({ error }) => {
    const harness = makeHarness({ latest: null, flushError: error });

    await expect(harness.service.saveDraft(BOOKING_ID, { body: 'x' })).rejects.toBe(error);
  });
});

describe('SessionNoteService.sendForApproval', () => {
  it('moves the draft to awaiting approval and stamps sentAt from the clock', async () => {
    const draft = note();
    const harness = makeHarness({ latest: draft });

    const dto = await harness.service.sendForApproval(BOOKING_ID);

    expect(draft.status).toBe('awaiting_approval');
    expect(draft.sentAt).toBe(NOW);
    expect(harness.tx.flush).toHaveBeenCalledTimes(1);
    expect(dto).toMatchObject({ status: 'awaiting_approval', sentAt: NOW.toISOString() });
  });

  it('announces the send after the commit, with ids and a version and never the text', async () => {
    const harness = makeHarness({ latest: note({ id: 'n7', version: 3 }) });

    await harness.service.sendForApproval(BOOKING_ID);

    expect(harness.eventBus.emit).toHaveBeenCalledExactlyOnceWith('notes.note.sent', {
      bookingId: BOOKING_ID,
      noteId: 'n7',
      version: 3,
    });
    expect(JSON.stringify(harness.eventBus.emit.mock.calls)).not.toContain('Revisit');
  });

  it('announces nothing when the transition is refused or rolled back', async () => {
    const refused = makeHarness({ latest: null });
    await expect(refused.service.sendForApproval(BOOKING_ID)).rejects.toBeInstanceOf(ConflictError);
    expect(refused.eventBus.emit).not.toHaveBeenCalled();

    const failed = makeHarness({ latest: note(), flushError: new Error('boom') });
    await expect(failed.service.sendForApproval(BOOKING_ID)).rejects.toThrow('boom');
    expect(failed.eventBus.emit).not.toHaveBeenCalled();
  });

  it.each([
    { case: 'there is no note', latest: null },
    { case: 'it was already sent', latest: note({ status: 'awaiting_approval', sentAt: NOW }) },
    { case: 'it was approved', latest: note({ status: 'approved', sentAt: NOW }) },
  ])('refuses with a 409 when $case', async ({ latest }) => {
    const harness = makeHarness({ latest });

    await expect(harness.service.sendForApproval(BOOKING_ID)).rejects.toThrow(
      new ConflictError(NOTE_NOTHING_TO_SEND_MESSAGE),
    );
    expect(harness.tx.flush).not.toHaveBeenCalled();
  });

  it('refuses the mentee before it touches a note', async () => {
    const harness = makeHarness({ session: MENTEE });

    await expect(harness.service.sendForApproval(BOOKING_ID)).rejects.toThrow(
      new ForbiddenError(NOTE_MENTOR_ONLY_MESSAGE),
    );
    expect(harness.em.transactional).not.toHaveBeenCalled();
  });
});

const AWAITING = () => note({ id: 'n9', version: 2, status: 'awaiting_approval', sentAt: NOW });

describe('SessionNoteService.approve', () => {
  it('approves the awaiting version, stamping decidedAt from the clock', async () => {
    const awaiting = AWAITING();
    const harness = makeHarness({ session: MENTEE, latest: awaiting });

    const dto = await harness.service.approve(BOOKING_ID);

    expect(awaiting.status).toBe('approved');
    expect(awaiting.decidedAt).toBe(NOW);
    expect(harness.tx.findOne).toHaveBeenCalledWith(
      SessionNote,
      { booking: BOOKING_ID },
      { orderBy: { version: 'desc' }, lockMode: LockMode.PESSIMISTIC_WRITE },
    );
    expect(dto).toMatchObject({ id: 'n9', status: 'approved', decidedAt: NOW.toISOString() });
  });

  it('announces the approval after the commit, with ids and a version and never the text', async () => {
    const harness = makeHarness({ session: MENTEE, latest: AWAITING() });

    await harness.service.approve(BOOKING_ID);

    expect(harness.eventBus.emit).toHaveBeenCalledExactlyOnceWith('notes.note.approved', {
      bookingId: BOOKING_ID,
      noteId: 'n9',
      version: 2,
    });
    expect(JSON.stringify(harness.eventBus.emit.mock.calls)).not.toContain('Revisit');
  });

  it.each([
    { case: 'there is no note', latest: null },
    { case: 'it is still a draft', latest: note() },
    { case: 'it was already approved', latest: note({ status: 'approved', sentAt: NOW }) },
    { case: 'it was declined', latest: note({ status: 'declined', declineComment: 'x', sentAt: NOW }) },
  ])('refuses with a 409 and announces nothing when $case', async ({ latest }) => {
    const harness = makeHarness({ session: MENTEE, latest });

    await expect(harness.service.approve(BOOKING_ID)).rejects.toThrow(
      new ConflictError(NOTE_NOT_AWAITING_MESSAGE),
    );
    expect(harness.tx.flush).not.toHaveBeenCalled();
    expect(harness.eventBus.emit).not.toHaveBeenCalled();
  });

  it('refuses the mentor, whose note it is, before it touches one', async () => {
    const harness = makeHarness({ session: MENTOR, latest: AWAITING() });

    await expect(harness.service.approve(BOOKING_ID)).rejects.toThrow(
      new ForbiddenError(NOTE_MENTEE_ONLY_MESSAGE),
    );
    expect(harness.em.transactional).not.toHaveBeenCalled();
  });

  it('refuses a stranger like the transcript does, and announces nothing on a failed write', async () => {
    const stranger = makeHarness({ session: { userId: STRANGER_ID, roles: [] } as unknown as Session });
    await expect(stranger.service.approve(BOOKING_ID)).rejects.toThrow(
      new ForbiddenError(SESSION_NOT_A_PARTY_MESSAGE),
    );

    const failed = makeHarness({ session: MENTEE, latest: AWAITING(), flushError: new Error('boom') });
    await expect(failed.service.approve(BOOKING_ID)).rejects.toThrow('boom');
    expect(failed.eventBus.emit).not.toHaveBeenCalled();
  });
});

describe('SessionNoteService.decline', () => {
  it('declines the awaiting version with the comment attached to it', async () => {
    const awaiting = AWAITING();
    const harness = makeHarness({ session: MENTEE, latest: awaiting });

    const dto = await harness.service.decline(BOOKING_ID, { comment: 'Too vague.' });

    expect(awaiting.status).toBe('declined');
    expect(awaiting.declineComment).toBe('Too vague.');
    expect(awaiting.decidedAt).toBe(NOW);
    expect(dto).toMatchObject({ status: 'declined', declineComment: 'Too vague.' });
  });

  it('announces the decline with the running count, never the note or the comment', async () => {
    const harness = makeHarness({ session: MENTEE, latest: AWAITING(), declinedCount: 2 });

    await harness.service.decline(BOOKING_ID, { comment: 'Secret reason.' });

    expect(harness.tx.count).toHaveBeenCalledWith(SessionNote, {
      booking: BOOKING_ID,
      status: 'declined',
    });
    expect(harness.eventBus.emit).toHaveBeenCalledExactlyOnceWith('notes.note.declined', {
      bookingId: BOOKING_ID,
      noteId: 'n9',
      version: 2,
      declineCount: 2,
    });
    expect(JSON.stringify(harness.eventBus.emit.mock.calls)).not.toContain('Secret');
  });

  it.each([
    { case: 'there is no note', latest: null },
    { case: 'it is a draft', latest: note() },
    { case: 'it was approved', latest: note({ status: 'approved', sentAt: NOW }) },
  ])('refuses with a 409 and announces nothing when $case', async ({ latest }) => {
    const harness = makeHarness({ session: MENTEE, latest });

    await expect(harness.service.decline(BOOKING_ID, { comment: 'x' })).rejects.toThrow(
      new ConflictError(NOTE_NOT_AWAITING_MESSAGE),
    );
    expect(harness.eventBus.emit).not.toHaveBeenCalled();
  });

  it('refuses the mentor before it touches a note', async () => {
    const harness = makeHarness({ session: MENTOR, latest: AWAITING() });

    await expect(harness.service.decline(BOOKING_ID, { comment: 'x' })).rejects.toThrow(
      new ForbiddenError(NOTE_MENTEE_ONLY_MESSAGE),
    );
    expect(harness.em.transactional).not.toHaveBeenCalled();
  });
});

describe('SessionNoteService.declineCounts', () => {
  const OPERATOR = { userId: STRANGER_ID, roles: ['operator'] } as Session;
  const declined = (bookingId: string) =>
    ({ booking: { id: bookingId }, status: 'declined' }) as unknown as ISessionNote;
  const bookingOf = (id: string, startsAt: string, mentor: string, mentee: string) =>
    ({
      id,
      startsAt: new Date(startsAt),
      mentee: { displayName: mentee },
      mentorProfile: { user: { displayName: mentor } },
    }) as unknown as IBooking;

  it('counts declined versions per session, most-declined first, as numbers and names', async () => {
    const harness = makeHarness({ session: OPERATOR });
    harness.em.find
      .mockResolvedValueOnce([declined('b1'), declined('b2'), declined('b2'), declined('b3')])
      .mockResolvedValueOnce([
        bookingOf('b1', '2026-09-14T16:00:00.000Z', 'Alex', 'Jamie'),
        bookingOf('b3', '2026-09-13T16:00:00.000Z', 'Sam', 'Kim'),
        bookingOf('b2', '2026-09-12T16:00:00.000Z', 'Alex', 'Lee'),
      ]);

    const counts = await harness.service.declineCounts();

    expect(counts).toEqual([
      {
        bookingId: 'b2',
        mentorName: 'Alex',
        menteeName: 'Lee',
        startsAt: '2026-09-12T16:00:00.000Z',
        declineCount: 2,
      },
      {
        bookingId: 'b3',
        mentorName: 'Sam',
        menteeName: 'Kim',
        startsAt: '2026-09-13T16:00:00.000Z',
        declineCount: 1,
      },
      {
        bookingId: 'b1',
        mentorName: 'Alex',
        menteeName: 'Jamie',
        startsAt: '2026-09-14T16:00:00.000Z',
        declineCount: 1,
      },
    ]);
  });

  it('never selects a note body or a decline comment, and no field of the result could hold one', async () => {
    const harness = makeHarness({ session: OPERATOR });
    harness.em.find
      .mockResolvedValueOnce([declined('b1')])
      .mockResolvedValueOnce([bookingOf('b1', '2026-09-14T16:00:00.000Z', 'Alex', 'Jamie')]);

    const counts = await harness.service.declineCounts();

    expect(harness.em.find).toHaveBeenNthCalledWith(
      1,
      SessionNote,
      { status: 'declined' },
      { fields: ['booking'] },
    );
    expect(Object.keys(counts[0]!).sort()).toEqual([
      'bookingId',
      'declineCount',
      'menteeName',
      'mentorName',
      'startsAt',
    ]);
  });

  it('answers an empty list without asking for bookings when nothing was declined', async () => {
    const harness = makeHarness({ session: OPERATOR, versions: [] });

    await expect(harness.service.declineCounts()).resolves.toEqual([]);
    expect(harness.em.find).toHaveBeenCalledTimes(1);
  });

  it.each([
    { case: 'a mentor', session: MENTOR },
    { case: 'a mentee', session: MENTEE },
  ])('refuses $case before reading anything', async ({ session }) => {
    const harness = makeHarness({ session });

    await expect(harness.service.declineCounts()).rejects.toMatchObject({ code: 'forbidden' });
    expect(harness.em.find).not.toHaveBeenCalled();
  });

  it('needs a session', async () => {
    const harness = makeHarness({ session: null });

    await expect(harness.service.declineCounts()).rejects.toBeInstanceOf(UnauthorizedError);
  });
});
