// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DisputeDto } from '@devmentor/core';
import type { ApiResource } from '@devmentor/ui/backend';
import { DISPUTE_OUTCOME_LABELS, DisputePanel } from './dispute-panel';

const harness = vi.hoisted(() => ({ useApiResource: vi.fn() }));
vi.mock('@devmentor/ui/backend', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@devmentor/ui/backend')>()),
  useApiResource: harness.useApiResource,
}));

const BOOKING_ID = '50000000-0000-4000-8000-000000000001';
const reload = vi.fn();
const OPEN: DisputeDto = {
  id: 'd-1',
  bookingId: BOOKING_ID,
  status: 'open',
  reason: 'It ended early.',
  raisedAt: '2026-10-08T11:00:00.000Z',
  raisedBy: 'mentee',
  outcome: null,
  outcomeNote: null,
  resolvedAt: null,
};
const RESOLVED: DisputeDto = {
  ...OPEN,
  status: 'resolved',
  outcome: 'manual_refund',
  outcomeNote: 'We refunded the session by hand.',
  resolvedAt: '2026-10-09T09:00:00.000Z',
};

function resource(data: DisputeDto | null | undefined, overrides: Partial<ApiResource<DisputeDto | null>> = {}) {
  harness.useApiResource.mockReturnValue({ data, loading: false, error: undefined, reload, ...overrides });
}

const panel = (windowState: 'not_started' | 'open' | 'ended' = 'ended') =>
  render(<DisputePanel bookingId={BOOKING_ID} windowState={windowState} timeZone="UTC" />);

beforeEach(() => {
  vi.clearAllMocks();
  resource(null);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('DisputePanel', () => {
  it('reads the session dispute through the party route and shows loading and errors', () => {
    resource(undefined, { loading: true });
    const { rerender } = panel();
    expect(harness.useApiResource).toHaveBeenCalledWith(`/api/disputes?booking=${BOOKING_ID}`);
    expect(screen.getByText('Checking for a dispute')).toBeTruthy();

    resource(undefined, { error: 'Could not check.' });
    rerender(<DisputePanel bookingId={BOOKING_ID} windowState="ended" timeZone="UTC" />);
    expect(screen.getByRole('alert').textContent).toContain('Could not check.');
  });

  it('offers nothing before the session starts', () => {
    const { container } = panel('not_started');
    expect(container.textContent).toBe('');
  });

  it('offers the raise form once the session has started, and posts the reason with the session id', async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, data: OPEN }), { status: 200, headers: { 'content-type': 'application/json' } }),
    );
    vi.stubGlobal('fetch', fetch);
    panel('open');
    expect(screen.getByRole('region', { name: 'Raise a dispute' }).textContent).toContain('Nothing is refunded automatically.');
    // Collapsed: the session screen carries no editable field until a party asks for one.
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Raise a dispute' }));

    fireEvent.change(screen.getByLabelText(/What went wrong\?/), { target: { value: 'It ended early.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send the dispute' }));

    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(fetch).toHaveBeenCalledWith('/api/disputes', expect.objectContaining({ method: 'POST' }));
    expect(JSON.parse(fetch.mock.calls[0]![1].body as string)).toEqual({
      bookingId: BOOKING_ID,
      reason: 'It ended early.',
    });
  });

  it('shows both parties that an open dispute is under review, with no second form', () => {
    resource(OPEN);
    panel();
    expect(screen.getByRole('heading', { name: 'Dispute under review' })).toBeTruthy();
    expect(screen.getByText(/raised on 8 October 2026/)).toBeTruthy();
    expect(screen.getByText('Reason given: It ended early.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Raise a dispute' })).toBeNull();
  });

  it('shows the recorded outcome and note, and allows a new dispute after a resolution', () => {
    resource(RESOLVED);
    panel();
    expect(screen.getByRole('heading', { name: 'Dispute resolved' })).toBeTruthy();
    expect(screen.getByText('Outcome: Refunded by hand by the DevMentor team')).toBeTruthy();
    expect(screen.getByText('We refunded the session by hand.')).toBeTruthy();
    expect(screen.getByText('Recorded on 9 October 2026.')).toBeTruthy();
    expect(screen.getByText('Reason given: It ended early.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Raise a dispute' })).toBeTruthy();
  });

  it('re-reads the dispute when the other party raised one first, and only then', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: false, error: { code: 'conflict', message: 'Already open.' } }), { status: 409, headers: { 'content-type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: false, error: { code: 'forbidden', message: 'Not yours.' } }), { status: 403, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetch);
    panel('ended');
    fireEvent.click(screen.getByRole('button', { name: 'Raise a dispute' }));
    fireEvent.change(screen.getByLabelText(/What went wrong\?/), { target: { value: 'It ended early.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send the dispute' }));
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());

    fireEvent.click(screen.getByRole('button', { name: 'Send the dispute' }));
    expect(await screen.findByText('Not yours.')).toBeTruthy();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('labels a no-refund outcome', () => {
    expect(DISPUTE_OUTCOME_LABELS.no_refund).toBe('No refund');
  });
});
