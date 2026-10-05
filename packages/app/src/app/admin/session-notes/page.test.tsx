import { beforeEach, describe, expect, it, vi } from 'vitest';
import { elements, text } from '../../../test/element-tree';
import { SessionNotes } from '../session-notes';

/**
 * `/admin/session-notes` invoked directly. A guarded page has two seams: the authorized tree,
 * and a sentinel thrown from the mocked guard for the redirected branch, because a real
 * `redirect()` raises a control-flow error and yields no tree to assert on.
 */

class RedirectSentinel extends Error {}

const session = vi.hoisted(() => ({
  requirePageRole: vi.fn(),
  withPageScope: vi.fn(),
  declineCounts: vi.fn(),
}));
vi.mock('../../../lib/session', () => ({
  requirePageRole: session.requirePageRole,
  withPageScope: session.withPageScope,
}));

const { default: AdminSessionNotesPage } = await import('./page');

const COUNTS = [{
  bookingId: 'b1',
  mentorName: 'Alex Laurent',
  menteeName: 'Jamie Chen',
  startsAt: '2026-09-14T16:05:00.000Z',
  declineCount: 2,
}];

beforeEach(() => {
  vi.clearAllMocks();
  session.requirePageRole.mockResolvedValue({ userId: 'u-3', roles: ['operator'] });
  session.declineCounts.mockResolvedValue(COUNTS);
  session.withPageScope.mockImplementation((run: (cradle: unknown) => unknown) =>
    run({ sessionNoteService: { declineCounts: session.declineCounts } }));
});

describe('admin session notes page', () => {
  it('enforces the operator role at the page, with its own path', async () => {
    await AdminSessionNotesPage();

    expect(session.requirePageRole).toHaveBeenCalledWith('operator', '/admin/session-notes');
  });

  it('renders the heading and hands the counts, read in the operator scope, to the list', async () => {
    const tree = await AdminSessionNotesPage();

    expect(text(tree)).toContain('Session notes');
    const list = elements(tree).find((element) => element.type === SessionNotes);
    expect(list?.props).toEqual({ counts: COUNTS });
    expect(session.declineCounts).toHaveBeenCalledOnce();
  });

  it('reads nothing and renders nothing when the guard redirects', async () => {
    session.requirePageRole.mockRejectedValue(new RedirectSentinel('NEXT_REDIRECT'));

    await expect(AdminSessionNotesPage()).rejects.toBeInstanceOf(RedirectSentinel);
    expect(session.withPageScope).not.toHaveBeenCalled();
  });
});
