// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OperatorDisputeDetailDto } from '@devmentor/core';
import { DisputeDetailClient, MANUAL_REFUND_COPY, OUTCOME_LABELS } from './dispute-detail-client';

const harness = vi.hoisted(() => ({ useApiResource: vi.fn() }));
vi.mock('@devmentor/ui/backend', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@devmentor/ui/backend')>()),
  useApiResource: harness.useApiResource,
}));

const reload = vi.fn();
const OPEN: OperatorDisputeDetailDto = {
  id: '70000000-0000-4000-8000-000000000001',
  bookingId: 'b-1',
  raisedAt: '2026-10-08T11:00:00.000Z',
  raisedByName: 'Jamie Chen',
  reason: 'It ended early.',
  menteeName: 'Jamie Chen',
  mentorName: 'Alex Laurent',
  sessionStartsAt: '2026-10-08T10:00:00.000Z',
  status: 'open',
  outcome: null,
  outcomeNote: null,
  resolvedAt: null,
  transcript: {
    bookingId: 'b-1',
    menteeName: 'Jamie Chen',
    mentorName: 'Alex Laurent',
    lengthMinutes: 50,
    window: { state: 'ended', startsAt: '2026-10-08T10:00:00.000Z', endsAt: '2026-10-08T10:50:00.000Z' },
    messages: [
      { id: 'm1', authorId: 'u1', authorName: 'Jamie Chen', body: 'Where do I validate?', createdAt: '2026-10-08T10:01:00.000Z' },
    ],
    answer: null,
  },
  history: [],
};

function loaded(data: OperatorDisputeDetailDto | undefined, overrides = {}) {
  harness.useApiResource.mockReturnValue({ data, loading: false, error: undefined, reload, ...overrides });
}

beforeEach(() => {
  vi.clearAllMocks();
  loaded(OPEN);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('DisputeDetailClient', () => {
  it('loads the dispute through the operator route, with loading and error states', () => {
    loaded(undefined, { loading: true });
    const { rerender } = render(<DisputeDetailClient disputeId="d 1" />);
    expect(harness.useApiResource).toHaveBeenCalledWith('/api/operator/disputes/d%201');
    expect(screen.getByRole('status').textContent).toContain('Opening the dispute…');
    loaded(undefined, { error: 'No such dispute.' });
    rerender(<DisputeDetailClient disputeId="d 1" />);
    expect(screen.getByRole('alert').textContent).toContain('No such dispute.');
  });

  it('shows the session, the reason, the transcript and the missing answer as evidence', () => {
    render(<DisputeDetailClient disputeId={OPEN.id} />);
    expect(screen.getByRole('heading', { name: 'Dispute 70000000' })).toBeTruthy();
    expect(screen.getByText(/Session between Jamie Chen \(mentee\) and Alex Laurent \(mentor\), 8 October 2026 at 10:00 UTC\. Raised by Jamie Chen\./)).toBeTruthy();
    expect(screen.getByText('It ended early.')).toBeTruthy();
    expect(screen.getByText('Where do I validate?')).toBeTruthy();
    expect(screen.getByText('10:01 UTC')).toBeTruthy();
    expect(screen.getByText('The mentor has not posted a written answer.')).toBeTruthy();
  });

  it('shows a posted answer and an empty transcript', () => {
    loaded({ ...OPEN, transcript: { ...OPEN.transcript, messages: [], answer: { body: 'Validate at the edge.', postedAt: '2026-10-08T11:00:00.000Z' } } });
    render(<DisputeDetailClient disputeId={OPEN.id} />);
    expect(screen.getByText('Validate at the edge.')).toBeTruthy();
    expect(screen.getByText('Nothing was written in this session.')).toBeTruthy();
  });

  it('records an outcome through the resolve route, saying refunds are done by hand', async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, data: OPEN }), { status: 200, headers: { 'content-type': 'application/json' } }),
    );
    vi.stubGlobal('fetch', fetch);
    render(<DisputeDetailClient disputeId={OPEN.id} />);
    expect(screen.getByText(MANUAL_REFUND_COPY)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/^Outcome/), { target: { value: 'manual_refund' } });
    fireEvent.change(screen.getByLabelText(/Note for both parties/), { target: { value: 'Refunded in Stripe.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record outcome' }));

    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(fetch).toHaveBeenCalledWith(`/api/operator/disputes/${OPEN.id}/resolve`, expect.objectContaining({ method: 'POST' }));
    expect(JSON.parse(fetch.mock.calls[0]![1].body as string)).toEqual({
      outcome: 'manual_refund',
      outcomeNote: 'Refunded in Stripe.',
    });
  });

  it('lists the session\'s other disputes with their outcomes', () => {
    loaded({
      ...OPEN,
      history: [
        { id: 'h1', status: 'resolved', reason: 'Earlier concern.', raisedAt: '2026-10-08T10:40:00.000Z', outcome: 'no_refund', outcomeNote: 'Covered.', resolvedAt: '2026-10-08T10:45:00.000Z' },
        { id: 'h2', status: 'resolved', reason: 'Noteless.', raisedAt: '2026-10-08T10:41:00.000Z', outcome: 'manual_refund', outcomeNote: null, resolvedAt: '2026-10-08T10:46:00.000Z' },
        { id: 'h3', status: 'open', reason: 'Still waiting.', raisedAt: '2026-10-08T10:42:00.000Z', outcome: null, outcomeNote: null, resolvedAt: null },
      ],
    });
    render(<DisputeDetailClient disputeId={OPEN.id} />);
    expect(screen.getByRole('region', { name: 'Other disputes about this session' })).toBeTruthy();
    expect(screen.getByText('No refund. Covered.')).toBeTruthy();
    expect(screen.getByText('Still open.')).toBeTruthy();
    expect(screen.getByText('Noteless.')).toBeTruthy();
  });

  it('re-reads the dispute when another operator resolved it first, and only then', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: false, error: { code: 'conflict', message: 'Already resolved.' } }), { status: 409, headers: { 'content-type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: false, error: { code: 'forbidden', message: 'No.' } }), { status: 403, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetch);
    render(<DisputeDetailClient disputeId={OPEN.id} />);
    fireEvent.change(screen.getByLabelText(/^Outcome/), { target: { value: 'no_refund' } });
    fireEvent.change(screen.getByLabelText(/Note for both parties/), { target: { value: 'Covered.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record outcome' }));
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());

    fireEvent.click(screen.getByRole('button', { name: 'Record outcome' }));
    expect(await screen.findByText('No.')).toBeTruthy();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('shows a recorded outcome without any way to change it', () => {
    loaded({ ...OPEN, status: 'resolved', outcome: 'no_refund', outcomeNote: 'The answer covered it.', resolvedAt: '2026-10-09T09:00:00.000Z' });
    render(<DisputeDetailClient disputeId={OPEN.id} />);
    expect(screen.getByText(`${OUTCOME_LABELS.no_refund}. The answer covered it.`)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Record outcome' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to open disputes' }).getAttribute('href')).toBe('/admin/disputes');
  });

  it('tolerates a resolved outcome with no note', () => {
    loaded({ ...OPEN, status: 'resolved', outcome: 'manual_refund', outcomeNote: null, resolvedAt: '2026-10-09T09:00:00.000Z' });
    render(<DisputeDetailClient disputeId={OPEN.id} />);
    expect(screen.getByText(`${OUTCOME_LABELS.manual_refund}.`, { exact: false })).toBeTruthy();
  });
});
