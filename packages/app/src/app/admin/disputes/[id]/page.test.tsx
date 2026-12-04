import { beforeEach, describe, expect, it, vi } from 'vitest';
import { elements, text } from '../../../../test/element-tree';
import { DisputeDetailClient } from './dispute-detail-client';

class RedirectSentinel extends Error {}

const session = vi.hoisted(() => ({ requirePageRole: vi.fn() }));
vi.mock('../../../../lib/session', () => ({ requirePageRole: session.requirePageRole }));

const { default: AdminDisputePage, dynamic } = await import('./page');
const params = Promise.resolve({ id: 'd 1' });

beforeEach(() => {
  vi.clearAllMocks();
  session.requirePageRole.mockResolvedValue({ userId: 'u-3', roles: ['operator'] });
});

describe('admin dispute detail page', () => {
  it('is dynamic and enforces the operator role with its own encoded path', async () => {
    await AdminDisputePage({ params });

    expect(dynamic).toBe('force-dynamic');
    expect(session.requirePageRole).toHaveBeenCalledWith('operator', '/admin/disputes/d%201');
  });

  it('renders the heading and hands the dispute id to the client detail', async () => {
    const tree = await AdminDisputePage({ params });

    expect(text(tree)).toContain('Dispute');
    const client = elements(tree).find((element) => element.type === DisputeDetailClient);
    expect(client?.props).toEqual({ disputeId: 'd 1' });
  });

  it('renders nothing when the guard refuses', async () => {
    session.requirePageRole.mockRejectedValue(new RedirectSentinel('NEXT_REDIRECT'));

    await expect(AdminDisputePage({ params })).rejects.toBeInstanceOf(RedirectSentinel);
  });
});
