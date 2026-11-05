import { beforeEach, describe, expect, it, vi } from 'vitest';
import { elements, text } from '../../../test/element-tree';
import { SettingsClient } from './settings-client';

/**
 * `/admin/settings` invoked directly: the authorized tree, and a sentinel thrown from the
 * mocked guard for the redirected branch (a real `redirect()` raises instead of returning).
 */

class RedirectSentinel extends Error {}

const session = vi.hoisted(() => ({ requirePageRole: vi.fn() }));
vi.mock('../../../lib/session', () => ({ requirePageRole: session.requirePageRole }));

const { default: AdminSettingsPage, dynamic } = await import('./page');

beforeEach(() => {
  vi.clearAllMocks();
  session.requirePageRole.mockResolvedValue({ userId: 'u-3', roles: ['operator'] });
});

describe('admin settings page', () => {
  it('is dynamic and enforces the operator role at the page, with its own path', async () => {
    await AdminSettingsPage();

    expect(dynamic).toBe('force-dynamic');
    expect(session.requirePageRole).toHaveBeenCalledWith('operator', '/admin/settings');
  });

  it('renders the heading the nav link names and hands the policy to the client panel', async () => {
    const tree = await AdminSettingsPage();

    expect(text(tree)).toContain('Settings');
    expect(elements(tree).some((element) => element.type === SettingsClient)).toBe(true);
  });

  it('renders nothing when the guard refuses', async () => {
    session.requirePageRole.mockRejectedValue(new RedirectSentinel('NEXT_REDIRECT'));

    await expect(AdminSettingsPage()).rejects.toBeInstanceOf(RedirectSentinel);
  });
});
