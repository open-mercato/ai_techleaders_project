// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiResource } from '@devmentor/ui/backend';
import type { BatchOverview, BatchReport, BatchSummary } from '@devmentor/core';
import { BATCH_SIZE, countLine, InvitationsClient, STOPPED_COPY } from './invitations-client';

const harness = vi.hoisted(() => ({ useApiResource: vi.fn() }));
vi.mock('@devmentor/ui/backend', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@devmentor/ui/backend')>()),
  useApiResource: harness.useApiResource,
}));

const BATCH_ID = '40000000-0000-4000-8000-000000000002';
const reloadOverview = vi.fn();
const reloadReport = vi.fn();

function summary(overrides: Partial<BatchSummary> = {}): BatchSummary {
  return {
    id: BATCH_ID,
    number: 2,
    openedAt: '2026-10-01T09:00:00.000Z',
    openedBy: 'Founder A',
    resumedAt: null,
    counts: { sent: 3, accepted: 2, published: 1 },
    ...overrides,
  };
}

const report: BatchReport = {
  batch: { id: BATCH_ID, number: 2 },
  rows: [
    {
      id: 'inv-1',
      email: 'ada@example.com',
      stackTags: ['TypeScript', 'React'],
      state: 'accepted',
      acceptedAt: '2026-09-20T09:00:00.000Z',
      publishDueAt: '2026-10-04T09:00:00.000Z',
      published: 'yes',
    },
    {
      id: 'inv-2',
      email: 'grace@example.com',
      stackTags: ['Python'],
      state: 'accepted',
      acceptedAt: '2026-10-05T09:00:00.000Z',
      publishDueAt: '2026-10-19T09:00:00.000Z',
      published: 'pending',
    },
    {
      id: 'inv-3',
      email: 'linus@example.com',
      stackTags: ['AI agents'],
      state: 'pending',
      acceptedAt: null,
      publishDueAt: null,
      published: null,
    },
  ],
  counts: { sent: 3, accepted: 2, published: 1 },
};

let overview: ApiResource<BatchOverview>;
let reportResource: ApiResource<BatchReport>;

function setOverview(data: BatchOverview | undefined, overrides: Partial<ApiResource<BatchOverview>> = {}) {
  overview = { data, loading: false, error: undefined, reload: reloadOverview, ...overrides };
}

function okResponse(data: unknown): Response {
  return new Response(JSON.stringify({ ok: true, data }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

beforeAll(() => {
  // Radix's checkbox measures itself; jsdom has no ResizeObserver.
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

beforeEach(() => {
  vi.clearAllMocks();
  setOverview({ batches: [summary()], stop: { stopped: false, required: 5 } });
  reportResource = { data: report, loading: false, error: undefined, reload: reloadReport };
  harness.useApiResource.mockImplementation((path: string) =>
    path === '/api/operator/invitation-batches' ? overview : reportResource,
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('countLine', () => {
  it('reads the counts as one phrase against the batch size', () => {
    expect(BATCH_SIZE).toBe(20);
    expect(countLine({ sent: 1, accepted: 0, published: 0 })).toBe(
      '1 of 20 sent, 0 accepted, 0 published within two weeks',
    );
  });
});

describe('InvitationsClient', () => {
  it('renders loading and errors through ResourcePanel', () => {
    setOverview(undefined, { loading: true });
    const { rerender } = render(<InvitationsClient />);
    expect(screen.getByRole('status').textContent).toContain('Loading invitation batches…');

    setOverview(undefined, { error: 'Could not load batches.' });
    rerender(<InvitationsClient />);
    expect(screen.getByRole('alert').textContent).toContain('Could not load batches.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reloadOverview).toHaveBeenCalledOnce();
  });

  it('invites an operator with no batch to open batch 1, deliberately', async () => {
    setOverview({ batches: [], stop: { stopped: false, required: 5 } });
    const fetch = vi.fn().mockResolvedValue(okResponse({ id: 'b1', number: 1 }));
    vi.stubGlobal('fetch', fetch);
    render(<InvitationsClient />);

    expect(screen.getByText('No invitation batches yet')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Create invitation' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open batch 1' }));

    await waitFor(() => expect(reloadOverview).toHaveBeenCalledOnce());
    expect(fetch).toHaveBeenCalledWith(
      '/api/operator/invitation-batches',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('treats backfilled batch 0 as closed and offers batch 1 instead of a form for it', () => {
    setOverview({
      batches: [summary({ id: 'b0', number: 0, openedBy: null, counts: { sent: 5, accepted: 1, published: 0 } })],
      stop: { stopped: false, required: 5 },
    });
    render(<InvitationsClient />);
    expect(screen.getByText('No batch is open')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open batch 1' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Create invitation' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Batch 0' })).toBeTruthy();
  });

  it('shows each batch with its heading, count line and report rows', () => {
    render(<InvitationsClient />);

    expect(screen.getByRole('heading', { name: 'Batch 2' })).toBeTruthy();
    expect(screen.getByText('3 of 20 sent, 2 accepted, 1 published within two weeks')).toBeTruthy();
    const table = screen.getByRole('table', { name: 'Invitations in Batch 2' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(3);
    expect(within(rows[0]!).getByText('Accepted')).toBeTruthy();
    expect(within(rows[0]!).getByText('Yes')).toBeTruthy();
    expect(within(rows[0]!).getByRole('list', { name: 'Technologies for ada@example.com' })).toBeTruthy();
    expect(within(rows[1]!).getByText('Not yet')).toBeTruthy();
    expect(within(rows[2]!).getByText('Pending')).toBeTruthy();
    expect(within(rows[2]!).getByText('Not accepted')).toBeTruthy();
    expect(within(rows[2]!).getAllByText('Not set')).toHaveLength(2);
    expect(harness.useApiResource).toHaveBeenCalledWith(`/api/operator/invitations?batch=${BATCH_ID}`);
  });

  it('labels the remaining verdicts and states', () => {
    reportResource = {
      ...reportResource,
      data: {
        ...report,
        rows: [
          { ...report.rows[0]!, id: 'a', published: 'no' },
          { ...report.rows[2]!, id: 'b', state: 'expired' },
          { ...report.rows[2]!, id: 'c', state: 'revoked' },
        ],
      },
    };
    render(<InvitationsClient />);
    expect(screen.getByText('No')).toBeTruthy();
    expect(screen.getByText('Expired')).toBeTruthy();
    expect(screen.getByText('Revoked')).toBeTruthy();
  });

  it('shows a batch report that is loading or failed through the table states', () => {
    reportResource = { data: undefined, loading: false, error: 'Report unavailable.', reload: reloadReport };
    render(<InvitationsClient />);
    expect(screen.getByText('Report unavailable.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reloadReport).toHaveBeenCalledOnce();
  });

  it('targets the newest batch with a free seat', () => {
    render(<InvitationsClient />);
    expect(screen.getByText('17 places left in Batch 2. The link works once.')).toBeTruthy();
    const select = screen.getByLabelText<HTMLSelectElement>(/^Batch/);
    expect(select.value).toBe(BATCH_ID);
    expect(within(select).getByRole('option', { name: 'Batch 2' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Open batch/ })).toBeNull();
  });

  it('creates an invitation, shows the link once, and copies it on request', async () => {
    const created = {
      id: 'inv-9',
      email: 'new@example.com',
      link: 'https://devmentor.test/invitation/TOKEN',
      expiresAt: '2026-10-22T12:00:00.000Z',
      emailSent: true,
    };
    const fetch = vi.fn().mockResolvedValue(okResponse(created));
    vi.stubGlobal('fetch', fetch);
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    render(<InvitationsClient />);

    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: 'new@example.com' } });
    fireEvent.click(screen.getByLabelText('React'));
    fireEvent.click(screen.getByRole('button', { name: 'Create invitation' }));

    expect(await screen.findByText('Invitation created for new@example.com')).toBeTruthy();
    expect(JSON.parse(fetch.mock.calls[0]![1].body as string)).toEqual({
      batchId: BATCH_ID,
      email: 'new@example.com',
      stackTags: ['React'],
    });
    expect(screen.getByText(/We emailed this link/).textContent).toContain('will not be shown again');
    const link = screen.getByLabelText<HTMLInputElement>('Invitation link');
    expect(link.value).toBe(created.link);
    fireEvent.focus(link);
    expect(reloadOverview).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy());
    expect(writeText).toHaveBeenCalledExactlyOnceWith(created.link);

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByLabelText('Invitation link')).toBeNull();
  });

  it('tells the operator to deliver the link by hand when the email was not sent', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        okResponse({
          id: 'inv-9',
          email: 'new@example.com',
          link: 'https://devmentor.test/invitation/TOKEN',
          expiresAt: '2026-10-22T12:00:00.000Z',
          emailSent: false,
        }),
      ),
    );
    render(<InvitationsClient />);
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: 'new@example.com' } });
    fireEvent.click(screen.getByLabelText('Python'));
    fireEvent.click(screen.getByRole('button', { name: 'Create invitation' }));

    expect(await screen.findByText(/The email could not be sent/)).toBeTruthy();
  });

  it('replaces the form with the open-next-batch decision when the newest batch is full', () => {
    setOverview({
      batches: [summary({ counts: { sent: 20, accepted: 9, published: 4 } }), summary({ id: 'b1', number: 1 })],
      stop: { stopped: false, required: 5 },
    });
    render(<InvitationsClient />);
    expect(screen.getByRole('heading', { name: 'Batch 2 is full' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open batch 3' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Create invitation' })).toBeNull();
  });

  it('shows the D18 stop and offers neither the form nor a new batch while stopped', () => {
    setOverview({
      batches: [summary({ counts: { sent: 20, accepted: 6, published: 4 } })],
      stop: { stopped: true, batchNumber: 2, publishers: 4, required: 5 },
    });
    render(<InvitationsClient />);
    expect(screen.getByRole('alert').textContent).toContain(STOPPED_COPY);
    expect(screen.queryByRole('button', { name: 'Create invitation' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Open batch/ })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Batch 2' })).toBeTruthy();
  });

  it('hides the form while stopped even when the newest batch has room', () => {
    setOverview({
      batches: [summary()],
      stop: { stopped: true, batchNumber: 1, publishers: 0, required: 5 },
    });
    render(<InvitationsClient />);
    expect(screen.queryByRole('button', { name: 'Create invitation' })).toBeNull();
  });
});
