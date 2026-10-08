import { beforeEach, describe, expect, it, vi } from 'vitest';
import { elements, text } from '../../../test/element-tree';
import { InvitationsClient } from './invitations-client';

/**
 * `/admin/invitations` invoked directly: the authorized tree, and a sentinel thrown from the
 * mocked guard for the redirected branch (a real `redirect()` raises instead of returning).
 */

class RedirectSentinel extends Error {}

const session = vi.hoisted(() => ({ requirePageRole: vi.fn() }));
vi.mock('../../../lib/session', () => ({ requirePageRole: session.requirePageRole }));

const { default: AdminInvitationsPage, dynamic } = await import('./page');

beforeEach(() => {
  vi.clearAllMocks();
  session.requirePageRole.mockResolvedValue({ userId: 'u-3', roles: ['operator'] });
});

describe('admin invitations page', () => {
  it('is dynamic and enforces the operator role at the page, with its own path', async () => {
    await AdminInvitationsPage();

    expect(dynamic).toBe('force-dynamic');
    expect(session.requirePageRole).toHaveBeenCalledWith('operator', '/admin/invitations');
  });

  it('renders the heading the nav link names and hands the batches to the client panel', async () => {
    const tree = await AdminInvitationsPage();

    expect(text(tree)).toContain('Invitations');
    expect(elements(tree).some((element) => element.type === InvitationsClient)).toBe(true);
  });

  it('renders nothing when the guard refuses', async () => {
    session.requirePageRole.mockRejectedValue(new RedirectSentinel('NEXT_REDIRECT'));

    await expect(AdminInvitationsPage()).rejects.toBeInstanceOf(RedirectSentinel);
  });
});
