import type { Cradle, OwnedActionOptions } from '@devmentor/core';
import { BadRequestError, ConflictError, ValidationError } from '@devmentor/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  actions: [] as OwnedActionOptions<unknown>[],
  report: vi.fn(),
  createInBatch: vi.fn(),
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

const BATCH_ID = '40000000-0000-4000-8000-000000000001';
const URL_BASE = 'https://devmentor.test/api/operator/invitations';

function cradle(session: unknown = { userId: 'operator-1', roles: ['operator'] }): Cradle {
  return {
    invitationService: { report: state.report, createInBatch: state.createInBatch },
    logger: { info: state.info },
    session: Promise.resolve(session),
  } as unknown as Cradle;
}

const post = (body: unknown) =>
  new Request(URL_BASE, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

const created = {
  id: 'inv-1',
  email: 'ada@example.com',
  link: 'https://devmentor.test/invitation/SECRET',
  expiresAt: '2026-10-22T12:00:00.000Z',
  emailSent: false,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('/api/operator/invitations', () => {
  it('exports two dynamic, operator-only actions', () => {
    expect(route.dynamic).toBe('force-dynamic');
    expect(route.GET).toBe('handler-1');
    expect(route.POST).toBe('handler-2');
    expect(getAction?.role).toBe('operator');
    expect(postAction?.role).toBe('operator');
  });

  it('GET reports on the batch named in the query', async () => {
    const report = { batch: { id: BATCH_ID, number: 1 }, rows: [], counts: { sent: 0, accepted: 0, published: 0 } };
    state.report.mockResolvedValue(report);
    await expect(
      getAction!.run(new Request(`${URL_BASE}?batch=${BATCH_ID}`), cradle(), undefined),
    ).resolves.toBe(report);
    expect(state.report).toHaveBeenCalledExactlyOnceWith(BATCH_ID);
  });

  it.each([[URL_BASE], [`${URL_BASE}?batch=`], [`${URL_BASE}?batch=batch-1`]])(
    'GET %s is a 400 before the service is asked',
    async (url) => {
      await expect(
        Promise.resolve().then(() => getAction!.run(new Request(url), cradle(), undefined)),
      ).rejects.toBeInstanceOf(BadRequestError);
      expect(state.report).not.toHaveBeenCalled();
    },
  );

  it('POST creates in the batch and logs ids only, never the link', async () => {
    state.createInBatch.mockResolvedValue(created);
    await expect(
      postAction!.run(
        post({ batchId: BATCH_ID, email: 'ada@example.com', stackTags: ['React'] }),
        cradle(),
        undefined,
      ),
    ).resolves.toBe(created);
    expect(state.createInBatch).toHaveBeenCalledExactlyOnceWith(BATCH_ID, {
      email: 'ada@example.com',
      stackTags: ['React'],
    });
    expect(state.info).toHaveBeenCalledExactlyOnceWith(
      { operatorId: 'operator-1', batchId: BATCH_ID, invitationId: 'inv-1', emailSent: false },
      'operator created an invitation',
    );
    expect(JSON.stringify(state.info.mock.calls)).not.toContain('SECRET');
  });

  it('POST still logs when the session resolved to nothing', async () => {
    state.createInBatch.mockResolvedValue(created);
    await postAction!.run(
      post({ batchId: BATCH_ID, email: 'ada@example.com', stackTags: ['React'] }),
      cradle(null),
      undefined,
    );
    expect(state.info).toHaveBeenCalledWith(
      expect.objectContaining({ operatorId: undefined }),
      'operator created an invitation',
    );
  });

  it('POST refuses an invalid body with field errors before the service runs', async () => {
    await expect(
      postAction!.run(post({ batchId: BATCH_ID, email: 'nope', stackTags: [] }), cradle(), undefined),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(state.createInBatch).not.toHaveBeenCalled();
  });

  it('POST passes the service conflicts (full, stopped, duplicate) through', async () => {
    const full = new ConflictError('This batch is full; open a new batch.');
    state.createInBatch.mockRejectedValue(full);
    await expect(
      postAction!.run(
        post({ batchId: BATCH_ID, email: 'ada@example.com', stackTags: ['React'] }),
        cradle(),
        undefined,
      ),
    ).rejects.toBe(full);
    expect(state.info).not.toHaveBeenCalled();
  });
});
