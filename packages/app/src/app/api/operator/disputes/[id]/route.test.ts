import type { Cradle, OwnedActionOptions } from '@devmentor/core';
import { describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ options: undefined as OwnedActionOptions<unknown> | undefined, getForOperator: vi.fn() }));

vi.mock('@devmentor/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@devmentor/core')>()),
  ownedAction: (options: OwnedActionOptions<unknown>) => {
    state.options = options;
    return 'GET';
  },
}));

const route = await import('./route');

describe('GET /api/operator/disputes/[id]', () => {
  it('returns the dispute with its transcript, operator only', async () => {
    expect(route.dynamic).toBe('force-dynamic');
    expect(route.GET).toBe('GET');
    expect(state.options?.role).toBe('operator');
    state.getForOperator.mockResolvedValue({ id: 'd-1', transcript: {} });
    await expect(
      state.options!.run(
        new Request('https://devmentor.test/api/operator/disputes/d-1'),
        { disputeService: { getForOperator: state.getForOperator } } as unknown as Cradle,
        { id: 'd-1' },
      ),
    ).resolves.toEqual({ id: 'd-1', transcript: {} });
    expect(state.getForOperator).toHaveBeenCalledExactlyOnceWith('d-1');
  });
});
