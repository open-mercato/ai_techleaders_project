import type { Cradle, OwnedActionOptions } from '@devmentor/core';
import { describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ options: undefined as OwnedActionOptions<unknown> | undefined, listOpen: vi.fn() }));

vi.mock('@devmentor/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@devmentor/core')>()),
  ownedAction: (options: OwnedActionOptions<unknown>) => {
    state.options = options;
    return 'GET';
  },
}));

const route = await import('./route');

describe('GET /api/operator/disputes', () => {
  it('lists open disputes for the operator only', async () => {
    expect(route.dynamic).toBe('force-dynamic');
    expect(route.GET).toBe('GET');
    expect(state.options?.role).toBe('operator');
    state.listOpen.mockResolvedValue([{ id: 'd-1' }]);
    await expect(
      state.options!.run(new Request('https://devmentor.test/api/operator/disputes'), {
        disputeService: { listOpen: state.listOpen },
      } as unknown as Cradle, undefined),
    ).resolves.toEqual([{ id: 'd-1' }]);
  });
});
