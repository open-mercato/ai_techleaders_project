import type { Cradle, OwnedActionOptions } from '@devmentor/core';
import { ValidationError } from '@devmentor/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  options: undefined as OwnedActionOptions<unknown> | undefined,
  resolve: vi.fn(),
  info: vi.fn(),
}));

vi.mock('@devmentor/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@devmentor/core')>()),
  ownedAction: (options: OwnedActionOptions<unknown>) => {
    state.options = options;
    return 'POST';
  },
}));

const route = await import('./route');

function cradle(session: unknown = { userId: 'operator-1', roles: ['operator'] }): Cradle {
  return {
    disputeService: { resolve: state.resolve },
    logger: { info: state.info },
    session: Promise.resolve(session),
  } as unknown as Cradle;
}
const post = (body: unknown) =>
  new Request('https://devmentor.test/api/operator/disputes/d-1/resolve', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  state.resolve.mockResolvedValue({ id: 'd-1', status: 'resolved' });
});

describe('POST /api/operator/disputes/[id]/resolve', () => {
  it('is a dynamic operator-only action', () => {
    expect(route.dynamic).toBe('force-dynamic');
    expect(route.POST).toBe('POST');
    expect(state.options?.role).toBe('operator');
  });

  it('records the outcome and logs who decided, never the note', async () => {
    const body = { outcome: 'no_refund', outcomeNote: 'SECRET NOTE' };
    await expect(state.options!.run(post(body), cradle(), { id: 'd-1' })).resolves.toEqual({
      id: 'd-1',
      status: 'resolved',
    });
    expect(state.resolve).toHaveBeenCalledExactlyOnceWith('d-1', body);
    expect(state.info).toHaveBeenCalledExactlyOnceWith(
      { operatorId: 'operator-1', disputeId: 'd-1', outcome: 'no_refund' },
      'operator resolved a dispute',
    );
    expect(JSON.stringify(state.info.mock.calls)).not.toContain('SECRET');
  });

  it('still logs when the session resolved to nothing', async () => {
    await state.options!.run(post({ outcome: 'manual_refund', outcomeNote: 'x' }), cradle(null), { id: 'd-1' });
    expect(state.info).toHaveBeenCalledWith(
      expect.objectContaining({ operatorId: undefined }),
      'operator resolved a dispute',
    );
  });

  it('refuses an unknown outcome before the service runs', async () => {
    await expect(
      state.options!.run(post({ outcome: 'automatic_refund', outcomeNote: 'x' }), cradle(), { id: 'd-1' }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(state.resolve).not.toHaveBeenCalled();
  });
});
