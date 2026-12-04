import type { Cradle, OwnedActionOptions } from '@devmentor/core';
import { BadRequestError, ConflictError, ValidationError } from '@devmentor/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  actions: [] as OwnedActionOptions<unknown>[],
  forBooking: vi.fn(),
  raise: vi.fn(),
  info: vi.fn(),
}));

vi.mock('@devmentor/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@devmentor/core')>()),
  ownedAction: (options: OwnedActionOptions<unknown>) => {
    state.actions.push(options);
    return `handler-${state.actions.length}`;
  },
}));

const route = await import('./route');
const [getAction, postAction] = state.actions;
const BOOKING_ID = '50000000-0000-4000-8000-000000000001';
const URL_BASE = 'https://devmentor.test/api/disputes';
const cradle = {
  disputeService: { forBooking: state.forBooking, raise: state.raise },
  logger: { info: state.info },
} as unknown as Cradle;
const post = (body: unknown) =>
  new Request(URL_BASE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('/api/disputes', () => {
  it('exports dynamic actions with no route role: the service answers the party question', () => {
    expect(route.dynamic).toBe('force-dynamic');
    expect(route.GET).toBe('handler-1');
    expect(route.POST).toBe('handler-2');
    expect(getAction?.role).toBeUndefined();
    expect(postAction?.role).toBeUndefined();
  });

  it('GET reads the session dispute named in the query', async () => {
    state.forBooking.mockResolvedValue(null);
    await expect(getAction!.run(new Request(`${URL_BASE}?booking=${BOOKING_ID}`), cradle, undefined)).resolves.toBeNull();
    expect(state.forBooking).toHaveBeenCalledExactlyOnceWith(BOOKING_ID);
  });

  it.each([[URL_BASE], [`${URL_BASE}?booking=b-1`]])('GET %s is a 400 before the service is asked', async (url) => {
    await expect(Promise.resolve().then(() => getAction!.run(new Request(url), cradle, undefined))).rejects.toBeInstanceOf(
      BadRequestError,
    );
    expect(state.forBooking).not.toHaveBeenCalled();
  });

  it('POST raises the dispute and logs ids, never the reason', async () => {
    const dispute = { id: 'd-1', bookingId: BOOKING_ID, raisedBy: 'mentee' };
    state.raise.mockResolvedValue(dispute);
    await expect(
      postAction!.run(post({ bookingId: BOOKING_ID, reason: 'SECRET REASON' }), cradle, undefined),
    ).resolves.toBe(dispute);
    expect(state.raise).toHaveBeenCalledExactlyOnceWith({ bookingId: BOOKING_ID, reason: 'SECRET REASON' });
    expect(state.info).toHaveBeenCalledExactlyOnceWith(
      { disputeId: 'd-1', bookingId: BOOKING_ID, raisedBy: 'mentee' },
      'disputes.dispute.raised',
    );
    expect(JSON.stringify(state.info.mock.calls)).not.toContain('SECRET');
  });

  it('POST refuses a blank reason before the service runs, and passes service conflicts through', async () => {
    await expect(postAction!.run(post({ bookingId: BOOKING_ID, reason: ' ' }), cradle, undefined)).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect(state.raise).not.toHaveBeenCalled();
    const conflict = new ConflictError('already open');
    state.raise.mockRejectedValue(conflict);
    await expect(postAction!.run(post({ bookingId: BOOKING_ID, reason: 'x' }), cradle, undefined)).rejects.toBe(conflict);
  });
});
