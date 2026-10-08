// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiResource } from '@devmentor/ui/backend';
import type { OperatorSettingsDto } from '@devmentor/core';
import { SettingsClient } from './settings-client';

const harness = vi.hoisted(() => ({ useApiResource: vi.fn() }));
vi.mock('@devmentor/ui/backend', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@devmentor/ui/backend')>()),
  useApiResource: harness.useApiResource,
}));

const reload = vi.fn();
const VIEW: OperatorSettingsDto = {
  settings: {
    currency: 'PLN',
    priceBounds: { p25: { minCents: 9_000, maxCents: 60_000 }, p50: { minCents: 18_000, maxCents: 120_000 } },
    feePercent: 20,
    updatedAt: '2026-10-08T09:00:00.000Z',
    updatedBy: null,
  },
  outOfBounds: [
    { id: 'p1', slug: 'ada', displayName: 'Ada Lovelace', price25Cents: 8_000, price50Cents: 20_000, outOfBounds: ['25'] },
    { id: 'p2', slug: null, displayName: 'Grace Hopper', price25Cents: null, price50Cents: 130_000, outOfBounds: ['50'] },
  ],
};

function resource(data: OperatorSettingsDto | undefined, overrides: Partial<ApiResource<OperatorSettingsDto>> = {}) {
  return { data, loading: false, error: undefined, reload, ...overrides };
}

beforeEach(() => {
  vi.clearAllMocks();
  harness.useApiResource.mockReturnValue(resource(VIEW));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('SettingsClient', () => {
  it('renders loading and errors through ResourcePanel, from the operator route', () => {
    harness.useApiResource.mockReturnValue(resource(undefined, { loading: true }));
    const { rerender } = render(<SettingsClient />);
    expect(screen.getByRole('status').textContent).toContain('Loading platform settings…');
    expect(harness.useApiResource).toHaveBeenCalledWith('/api/operator/settings');

    harness.useApiResource.mockReturnValue(resource(undefined, { error: 'Settings unavailable.' }));
    rerender(<SettingsClient />);
    expect(screen.getByRole('alert').textContent).toContain('Settings unavailable.');
  });

  it('shows the stored policy in whole PLN with the fixed currency chip', () => {
    render(<SettingsClient />);
    expect(screen.getByRole('heading', { name: 'Price policy' })).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Fixed platform facts' })).getByText('Currency: PLN')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(/25-minute minimum/).value).toBe('90');
    expect(screen.getByLabelText<HTMLInputElement>(/25-minute maximum/).value).toBe('600');
    expect(screen.getByLabelText<HTMLInputElement>(/50-minute minimum/).value).toBe('180');
    expect(screen.getByLabelText<HTMLInputElement>(/50-minute maximum/).value).toBe('1200');
    expect(screen.getByLabelText<HTMLInputElement>(/Platform fee/).value).toBe('20');
    expect(screen.getByText('Default values, not changed in the product yet.')).toBeTruthy();
  });

  it('names who changed the policy last', () => {
    harness.useApiResource.mockReturnValue(resource({ ...VIEW, settings: { ...VIEW.settings, updatedBy: 'Founder A' } }));
    render(<SettingsClient />);
    expect(screen.getByText(/Last changed by Founder A on/)).toBeTruthy();
  });

  it('lists flagged mentors with the offending price marked, and says nothing is changed', () => {
    render(<SettingsClient />);
    const table = screen.getByRole('table', { name: 'Mentors whose prices are outside the bounds' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(within(rows[0]!).getByText('Ada Lovelace')).toBeTruthy();
    expect(within(rows[0]!).getByText('PLN 80.00')).toBeTruthy();
    expect(within(rows[0]!).getAllByText('Outside the bounds')).toHaveLength(1);
    expect(within(rows[1]!).getByText('Not published')).toBeTruthy();
    expect(within(rows[1]!).getByText('Not set')).toBeTruthy();
    expect(within(rows[1]!).getByText('PLN 1300.00')).toBeTruthy();
    expect(screen.getByText(/Their prices are not changed here/)).toBeTruthy();
  });

  it('shows an empty state when every mentor is inside the bounds', () => {
    harness.useApiResource.mockReturnValue(resource({ ...VIEW, outOfBounds: [] }));
    render(<SettingsClient />);
    expect(screen.getByText('Every mentor is inside the bounds')).toBeTruthy();
  });

  it('saves the policy with PUT, announces it and reloads', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, data: VIEW }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetch);
    render(<SettingsClient />);
    fireEvent.change(screen.getByLabelText(/Platform fee/), { target: { value: '15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));

    expect(await screen.findByText('Settings saved.')).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith('/api/operator/settings', expect.objectContaining({ method: 'PUT' }));
    expect(JSON.parse(fetch.mock.calls[0]![1].body as string)).toEqual({
      min25: 90, max25: 600, min50: 180, max50: 1200, feePercent: 15,
    });
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
  });

  it('retracts "Settings saved." when the next save is refused', async () => {
    const ok = new Response(JSON.stringify({ ok: true, data: VIEW }), { status: 200, headers: { 'content-type': 'application/json' } });
    const refused = new Response(
      JSON.stringify({ ok: false, error: { code: 'forbidden', message: 'You do not have access.' } }),
      { status: 403, headers: { 'content-type': 'application/json' } },
    );
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(ok).mockResolvedValueOnce(refused));
    render(<SettingsClient />);
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Settings saved.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('You do not have access.')).toBeTruthy();
    expect(screen.queryByText('Settings saved.')).toBeNull();
  });

  it('refuses an inverted bound in the browser before any request', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    render(<SettingsClient />);
    fireEvent.change(screen.getByLabelText(/25-minute minimum/), { target: { value: '700' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('The 25-minute minimum cannot be above its maximum.')).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });
});
