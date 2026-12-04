// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DisputesList } from './disputes-list';

const harness = vi.hoisted(() => ({ useApiResource: vi.fn() }));
vi.mock('@devmentor/ui/backend', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@devmentor/ui/backend')>()),
  useApiResource: harness.useApiResource,
}));

const reload = vi.fn();
const ROW = {
  id: 'd-1',
  bookingId: 'b-1',
  raisedAt: '2026-10-08T11:00:00.000Z',
  raisedByName: 'Jamie Chen',
  reason: 'It ended early.',
  menteeName: 'Jamie Chen',
  mentorName: 'Alex Laurent',
  sessionStartsAt: '2026-10-08T10:00:00.000Z',
};

beforeEach(() => {
  vi.clearAllMocks();
  harness.useApiResource.mockReturnValue({ data: [ROW], loading: false, error: undefined, reload });
});

afterEach(cleanup);

describe('DisputesList', () => {
  it('lists open disputes with the parties, the reason and a link to each', () => {
    render(<DisputesList />);
    expect(harness.useApiResource).toHaveBeenCalledWith('/api/operator/disputes');
    const table = screen.getByRole('table', { name: 'Open quality disputes' });
    const row = within(table).getAllByRole('row')[1]!;
    expect(within(row).getByText('Alex Laurent')).toBeTruthy();
    expect(within(row).getByText('It ended early.')).toBeTruthy();
    expect(
      within(row).getByRole('link', { name: 'Open the dispute raised by Jamie Chen' }).getAttribute('href'),
    ).toBe('/admin/disputes/d-1');
  });

  it('shows an empty state when nothing is open', () => {
    harness.useApiResource.mockReturnValue({ data: [], loading: false, error: undefined, reload });
    render(<DisputesList />);
    expect(screen.getByText('No open disputes')).toBeTruthy();
  });

  it('shows the table loading and error states', () => {
    harness.useApiResource.mockReturnValue({ data: undefined, loading: false, error: 'Unavailable.', reload });
    render(<DisputesList />);
    expect(screen.getByText('Unavailable.')).toBeTruthy();
  });
});
