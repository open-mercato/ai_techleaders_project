import type { Cradle, OwnedActionOptions } from '@devmentor/core';
import { ConflictError } from '@devmentor/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  options: undefined as OwnedActionOptions<unknown> | undefined,
  approve: vi.fn(),
}));

vi.mock('@devmentor/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@devmentor/core')>()),
  ownedAction: (options: OwnedActionOptions<unknown>) => {
    state.options = options;
    return 'POST';
  },
}));

const route = await import('./route');
const cradle = {
  sessionNoteService: { approve: state.approve },
} as unknown as Cradle;
const BOOKING_ID = '50000000-0000-4000-8000-000000000001';

function options(): OwnedActionOptions<unknown> {
  if (state.options === undefined) throw new Error('route.ts did not configure its action');
  return state.options;
}

function request(): Request {
  return new Request(`https://devmentor.test/api/notes/${BOOKING_ID}/approve`, { method: 'POST' });
}

beforeEach(() => {
  vi.clearAllMocks();
  state.approve.mockResolvedValue({ id: 'n1', status: 'approved' });
});

describe('POST /api/notes/[bookingId]/approve', () => {
  it('is a single POST with no role of its own', () => {
    expect(route.dynamic).toBe('force-dynamic');
    expect(route.POST).toBe('POST');
    expect(options().role).toBeUndefined();
  });

  it('approves the note of the session named in the address', async () => {
    await expect(options().run(request(), cradle, { bookingId: BOOKING_ID })).resolves.toEqual({
      id: 'n1',
      status: 'approved',
    });
    expect(state.approve).toHaveBeenCalledExactlyOnceWith(BOOKING_ID);
  });

  it('refuses an address with no booking id, before reaching the service', async () => {
    await expect(options().run(request(), cradle, undefined)).rejects.toMatchObject({
      code: 'not_found',
    });
    expect(state.approve).not.toHaveBeenCalled();
  });

  it('passes a state refusal through for the envelope mapper', async () => {
    const conflict = new ConflictError('There is no note waiting for your decision.');
    state.approve.mockRejectedValue(conflict);

    await expect(options().run(request(), cradle, { bookingId: BOOKING_ID })).rejects.toBe(
      conflict,
    );
  });
});
