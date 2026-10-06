import type {
  AnswerUpdateInput,
  Cradle,
  OwnedResourceRouteOptions,
  SessionAnswerDto,
} from '@devmentor/core';
import { ConflictError, answerUpdateSchema } from '@devmentor/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  options: undefined as
    | OwnedResourceRouteOptions<SessionAnswerDto, AnswerUpdateInput>
    | undefined,
  postAnswer: vi.fn(),
}));

vi.mock('@devmentor/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@devmentor/core')>()),
  makeOwnedResourceRoute: (
    options: OwnedResourceRouteOptions<SessionAnswerDto, AnswerUpdateInput>,
  ) => {
    state.options = options;
    return { GET: 'RESOURCE_GET', PUT: 'PUT' };
  },
}));

const route = await import('./route');
const cradle = {
  textSessionService: { postAnswer: state.postAnswer },
} as unknown as Cradle;
const BOOKING_ID = '50000000-0000-4000-8000-000000000001';

function options(): OwnedResourceRouteOptions<SessionAnswerDto, AnswerUpdateInput> {
  if (state.options === undefined) throw new Error('route.ts did not configure its resource');
  return state.options;
}

function request(): Request {
  return new Request(`https://devmentor.test/api/sessions/${BOOKING_ID}/answer`, {
    method: 'PUT',
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  state.postAnswer.mockResolvedValue({
    body: 'Validate at the boundary.',
    postedAt: '2026-09-14T17:00:00.000Z',
  });
});

describe('PUT /api/sessions/[bookingId]/answer', () => {
  it('exposes only PUT, so the answer has one read path', () => {
    expect(route.dynamic).toBe('force-dynamic');
    expect(route.PUT).toBe('PUT');
    expect(route).not.toHaveProperty('GET');
  });

  it('asks for no role and validates only the body shape', () => {
    expect(options().role).toBeUndefined();
    expect(options().updateSchema).toBe(answerUpdateSchema);
    expect(options().get).toBeUndefined();
  });

  it('posts the validated body into the session named in the address', async () => {
    await expect(
      options().update?.(request(), cradle, { bookingId: BOOKING_ID }, { body: 'Use a transaction.' }),
    ).resolves.toMatchObject({ postedAt: '2026-09-14T17:00:00.000Z' });
    expect(state.postAnswer).toHaveBeenCalledExactlyOnceWith(BOOKING_ID, {
      body: 'Use a transaction.',
    });
  });

  it('refuses an address with no booking id, before reaching the service', async () => {
    await expect(
      options().update?.(request(), cradle, undefined, { body: 'Hello' }),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect(state.postAnswer).not.toHaveBeenCalled();
  });

  it('passes a not-started refusal through for the envelope mapper', async () => {
    const conflict = new ConflictError('This session has not started yet.');
    state.postAnswer.mockRejectedValue(conflict);

    await expect(
      options().update?.(request(), cradle, { bookingId: BOOKING_ID }, { body: 'Early' }),
    ).rejects.toBe(conflict);
  });
});
