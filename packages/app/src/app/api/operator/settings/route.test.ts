import type { Cradle, OwnedActionOptions } from '@devmentor/core';
import { ValidationError } from '@devmentor/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  actions: [] as OwnedActionOptions<unknown>[],
  details: vi.fn(),
  update: vi.fn(),
  listOutOfBounds: vi.fn(),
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
const [getAction, putAction] = state.actions;

const SETTINGS = {
  currency: 'PLN',
  priceBounds: { p25: { minCents: 9_000, maxCents: 60_000 }, p50: { minCents: 18_000, maxCents: 120_000 } },
  feePercent: 20,
  updatedAt: '2026-10-08T09:00:00.000Z',
  updatedBy: null,
};
const FLAGGED = [{ id: 'p1', slug: 'ada', displayName: 'Ada', price25Cents: 8_000, price50Cents: 20_000, outOfBounds: ['25'] }];

function cradle(session: unknown = { userId: 'operator-1', roles: ['operator'] }): Cradle {
  return {
    platformSettingsService: { details: state.details, update: state.update },
    mentorProfileService: { listOutOfBounds: state.listOutOfBounds },
    logger: { info: state.info },
    session: Promise.resolve(session),
  } as unknown as Cradle;
}

const put = (body: unknown) =>
  new Request('https://devmentor.test/api/operator/settings', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  state.details.mockResolvedValue(SETTINGS);
  state.update.mockResolvedValue({ ...SETTINGS, feePercent: 15, updatedBy: 'Founder A' });
  state.listOutOfBounds.mockResolvedValue(FLAGGED);
});

describe('/api/operator/settings', () => {
  it('exports two dynamic, operator-only actions', () => {
    expect(route.dynamic).toBe('force-dynamic');
    expect(route.GET).toBe('handler-1');
    expect(route.PUT).toBe('handler-2');
    expect(getAction?.role).toBe('operator');
    expect(putAction?.role).toBe('operator');
  });

  it('GET returns the policy with the mentors now outside it', async () => {
    await expect(
      getAction!.run(new Request('https://devmentor.test/api/operator/settings'), cradle(), undefined),
    ).resolves.toEqual({ settings: SETTINGS, outOfBounds: FLAGGED });
    expect(state.listOutOfBounds).toHaveBeenCalledExactlyOnceWith(SETTINGS);
  });

  it('PUT stores the policy, flags against the new bounds, and logs who changed it', async () => {
    const body = { min25: 100, max25: 500, min50: 200, max50: 1_000, feePercent: 15 };
    const result = await putAction!.run(put(body), cradle(), undefined);

    expect(state.update).toHaveBeenCalledExactlyOnceWith(body);
    expect(state.listOutOfBounds).toHaveBeenCalledWith(expect.objectContaining({ feePercent: 15 }));
    expect(result).toEqual({
      settings: expect.objectContaining({ feePercent: 15, updatedBy: 'Founder A' }),
      outOfBounds: FLAGGED,
    });
    expect(state.info).toHaveBeenCalledExactlyOnceWith(
      { operatorId: 'operator-1', feePercent: 15, priceBounds: SETTINGS.priceBounds },
      'operator updated the platform price policy',
    );
  });

  it('PUT still logs when the session resolved to nothing', async () => {
    await putAction!.run(put({ min25: 1, max25: 2, min50: 3, max50: 4, feePercent: 0 }), cradle(null), undefined);
    expect(state.info).toHaveBeenCalledWith(
      expect.objectContaining({ operatorId: undefined }),
      'operator updated the platform price policy',
    );
  });

  it('PUT refuses an inverted bound with field errors before the service runs', async () => {
    const error = await Promise.resolve(
      putAction!.run(put({ min25: 600, max25: 500, min50: 200, max50: 1_000, feePercent: 101 }), cradle(), undefined),
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).fieldErrors).toMatchObject({
      min25: ['The 25-minute minimum cannot be above its maximum.'],
      feePercent: ['The fee cannot be above 100%.'],
    });
    expect(state.update).not.toHaveBeenCalled();
  });
});
