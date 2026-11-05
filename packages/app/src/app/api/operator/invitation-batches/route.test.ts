import type { Cradle, OwnedActionOptions } from '@devmentor/core';
import { ConflictError } from '@devmentor/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  actions: [] as OwnedActionOptions<unknown>[],
  listBatches: vi.fn(),
  openBatch: vi.fn(),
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

function cradle(session: unknown = { userId: 'operator-1', roles: ['operator'] }): Cradle {
  return {
    invitationService: { listBatches: state.listBatches, openBatch: state.openBatch },
    logger: { info: state.info },
    session: Promise.resolve(session),
  } as unknown as Cradle;
}

const request = (method = 'GET') =>
  new Request('https://devmentor.test/api/operator/invitation-batches', { method });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('/api/operator/invitation-batches', () => {
  it('exports two dynamic, operator-only actions', () => {
    expect(route.dynamic).toBe('force-dynamic');
    expect(route.GET).toBe('handler-1');
    expect(route.POST).toBe('handler-2');
    expect(getAction?.role).toBe('operator');
    expect(postAction?.role).toBe('operator');
  });

  it('GET returns the batch overview with the D18 stop', async () => {
    const overview = { batches: [], stop: { stopped: false, required: 5 } };
    state.listBatches.mockResolvedValue(overview);
    await expect(getAction!.run(request(), cradle(), undefined)).resolves.toBe(overview);
    expect(state.listBatches).toHaveBeenCalledExactlyOnceWith();
  });

  it('POST opens the next batch and records who opened it', async () => {
    state.openBatch.mockResolvedValue({ id: 'batch-3', number: 3 });
    await expect(postAction!.run(request('POST'), cradle(), undefined)).resolves.toEqual({
      id: 'batch-3',
      number: 3,
    });
    expect(state.info).toHaveBeenCalledExactlyOnceWith(
      { operatorId: 'operator-1', batchId: 'batch-3', number: 3 },
      'operator opened an invitation batch',
    );
  });

  it('POST still logs when the session resolved to nothing', async () => {
    state.openBatch.mockResolvedValue({ id: 'batch-1', number: 1 });
    await postAction!.run(request('POST'), cradle(null), undefined);
    expect(state.info).toHaveBeenCalledWith(
      expect.objectContaining({ operatorId: undefined }),
      'operator opened an invitation batch',
    );
  });

  it('POST lets the stop refusal through untouched and logs nothing', async () => {
    const refusal = new ConflictError('Invitations are stopped');
    state.openBatch.mockRejectedValue(refusal);
    await expect(postAction!.run(request('POST'), cradle(), undefined)).rejects.toBe(refusal);
    expect(state.info).not.toHaveBeenCalled();
  });
});
