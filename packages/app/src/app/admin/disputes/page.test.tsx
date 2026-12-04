import { beforeEach, describe, expect, it, vi } from 'vitest';
import { elements, text } from '../../../test/element-tree';
import { DisputesList } from './disputes-list';

/**
 * `/admin/disputes` invoked directly: the authorized tree, and a sentinel thrown from the
 * mocked guard for the redirected branch (a real `redirect()` raises instead of returning).
 */

class RedirectSentinel extends Error {}

const session = vi.hoisted(() => ({ requirePageRole: vi.fn() }));
vi.mock('../../../lib/session', () => ({ requirePageRole: session.requirePageRole }));

const { default: AdminDisputesPage, dynamic } = await import('./page');

beforeEach(() => {
  vi.clearAllMocks();
  session.requirePageRole.mockResolvedValue({ userId: 'u-3', roles: ['operator'] });
});

describe('admin disputes page', () => {
  it('is dynamic and enforces the operator role at the page, with its own path', async () => {
    await AdminDisputesPage();

    expect(dynamic).toBe('force-dynamic');
    expect(session.requirePageRole).toHaveBeenCalledWith('operator', '/admin/disputes');
  });

  it('renders the heading the nav link names and hands the list to the client table', async () => {
    const tree = await AdminDisputesPage();

    expect(text(tree)).toContain('Disputes');
    expect(elements(tree).some((element) => element.type === DisputesList)).toBe(true);
  });

  it('renders nothing when the guard refuses', async () => {
    session.requirePageRole.mockRejectedValue(new RedirectSentinel('NEXT_REDIRECT'));

    await expect(AdminDisputesPage()).rejects.toBeInstanceOf(RedirectSentinel);
  });
});
