import type { Cradle, OwnedActionOptions } from '@devmentor/core';
import { beforeEach, vi } from 'vitest';
import { describeBookingAction } from '../../booking-action-suite';

const state = vi.hoisted(() => ({
  options: undefined as OwnedActionOptions<unknown> | undefined,
  sendForApproval: vi.fn(),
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
  state.sendForApproval.mockResolvedValue({ id: 'n1', status: 'awaiting_approval' });
});

describeBookingAction({
  action: 'send',
  verb: 'sends',
  route,
  options: () => {
    if (state.options === undefined) throw new Error('route.ts did not configure its action');
    return state.options;
  },
  cradle: { sessionNoteService: { sendForApproval: state.sendForApproval } } as unknown as Cradle,
  service: state.sendForApproval,
  result: { id: 'n1', status: 'awaiting_approval' },
  refusal: 'There is no draft to send.',
});
