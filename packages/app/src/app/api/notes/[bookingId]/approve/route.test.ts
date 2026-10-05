import type { Cradle, OwnedActionOptions } from '@devmentor/core';
import { beforeEach, vi } from 'vitest';
import { describeBookingAction } from '../../booking-action-suite';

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

beforeEach(() => {
  vi.clearAllMocks();
  state.approve.mockResolvedValue({ id: 'n1', status: 'approved' });
});

describeBookingAction({
  action: 'approve',
  verb: 'approves',
  route,
  options: () => {
    if (state.options === undefined) throw new Error('route.ts did not configure its action');
    return state.options;
  },
  cradle: { sessionNoteService: { approve: state.approve } } as unknown as Cradle,
  service: state.approve,
  result: { id: 'n1', status: 'approved' },
  refusal: 'There is no note waiting for your decision.',
});
