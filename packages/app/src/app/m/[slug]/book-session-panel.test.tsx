// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const router = vi.hoisted(() => ({ push: vi.fn() }));
const api = vi.hoisted(() => ({ apiCall: vi.fn() }));
const navigate = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@devmentor/ui/backend', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@devmentor/ui/backend')>()),
  apiCall: api.apiCall,
}));

const { BookSessionPanel, bookingReturnTo, leaveForCheckout } = await import(
  './book-session-panel'
);
type BookableSlot = import('./booking-slots').BookableSlot;

const realResolvedOptions = Intl.DateTimeFormat.prototype.resolvedOptions;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
beforeEach(() => {
  vi.clearAllMocks();
  // The panel switches to the viewer's zone after mounting, so a test that waits sees the
  // host's zone. Pin the viewer to UTC so '09:00' means the seeded slot on every machine.
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(
    function (this: Intl.DateTimeFormat) {
      return { ...realResolvedOptions.call(this), timeZone: 'UTC' };
    },
  );
  api.apiCall.mockImplementation(async (path: string) =>
    path === '/api/bookings'
      ? { ok: true, data: { id: 'booking-1' } }
      : { ok: true, data: { url: 'https://checkout.test/cs_1' } },
  );
});

/** Choose the seeded time and a length, then press the action. */
function chooseAndSubmit(length: RegExp = /25 minutes/) {
  fireEvent.click(screen.getByRole('button', { name: '09:00' }));
  fireEvent.click(screen.getByRole('button', { name: length }));
  fireEvent.click(screen.getByRole('button', { name: 'Continue to payment' }));
}

const slots: BookableSlot[] = [
  { id: 'ok', startsAt: '2026-09-20T09:00:00.000Z', meetsLeadTime: true, viableLengths: [25, 50] },
  { id: 'soon', startsAt: '2026-09-20T10:00:00.000Z', meetsLeadTime: false, viableLengths: [25, 50] },
];
const prices = { price25Cents: 12_000, price50Cents: 22_000, currency: 'PLN' };

function panel(overrides: Partial<Parameters<typeof BookSessionPanel>[0]> = {}) {
  return <BookSessionPanel
    mentorSlug="ada"
    mentorName="Ada Lovelace"
    slots={slots}
    prices={prices}
    signedInAsMentee
    navigate={navigate}
    {...overrides}
  />;
}

describe('leaveForCheckout', () => {
  it('leaves the app entirely, because the destination is not a route in it', () => {
    const assign = vi.fn();
    const original = Object.getOwnPropertyDescriptor(window, 'location')!;
    Object.defineProperty(window, 'location', { configurable: true, value: { assign } });

    try {
      leaveForCheckout('https://checkout.test/cs_1');
      expect(assign).toHaveBeenCalledExactlyOnceWith('https://checkout.test/cs_1');
    } finally {
      Object.defineProperty(window, 'location', original);
    }
  });
});

describe('bookingReturnTo', () => {
  it('names the mentor page, carrying the chosen time when there is one', () => {
    expect(bookingReturnTo('ada', null)).toBe('/m/ada');
    expect(bookingReturnTo('ada', 'slot 1')).toBe('/m/ada?slot=slot%201');
  });
});

describe('BookSessionPanel', () => {
  it('offers both lengths at the mentor own prices', () => {
    render(panel());

    expect(screen.getByRole('button', { name: /25 minutes/ }).textContent).toContain('PLN 120.00');
    expect(screen.getByRole('button', { name: /50 minutes/ }).textContent).toContain('PLN 220.00');
  });

  it('disables a time inside the two-hour rule and says why', () => {
    render(panel());

    const blocked = screen.getByRole('button', { name: '10:00' });
    expect(blocked.hasAttribute('disabled')).toBe(true);
    expect(screen.getByText('Starts in less than two hours.')).toBeTruthy();
  });

  it('disables a booked time and says why instead of letting it 409 on submit (#74)', () => {
    render(panel({
      slots: [{ id: 'taken', startsAt: '2026-09-20T09:00:00.000Z', meetsLeadTime: true, viableLengths: [] }],
    }));

    expect(screen.getByRole('button', { name: '09:00' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByText('Already booked.')).toBeTruthy();
  });

  it('offers only the lengths that fit before the next booked session', () => {
    render(panel({
      slots: [{ id: 'short', startsAt: '2026-09-20T09:00:00.000Z', meetsLeadTime: true, viableLengths: [25] }],
    }));

    // Choosing 50 minutes first, then the time it does not fit, drops the choice.
    fireEvent.click(screen.getByRole('button', { name: /50 minutes/ }));
    fireEvent.click(screen.getByRole('button', { name: '09:00' }));

    const fifty = screen.getByRole('button', { name: /50 minutes/ });
    expect(fifty.hasAttribute('disabled')).toBe(true);
    expect(fifty.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('Runs into a session that is already booked.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Continue to payment' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /25 minutes/ }));
    expect(screen.getByRole('button', { name: 'Continue to payment' })).toBeTruthy();
  });

  it('shows the price for the chosen length before anything is charged', () => {
    render(panel());

    fireEvent.click(screen.getByRole('button', { name: '09:00' }));
    fireEvent.click(screen.getByRole('button', { name: /50 minutes/ }));

    const summary = screen.getByRole('region', { name: /Your session with Ada Lovelace/ });
    expect(summary.textContent).toContain('PLN 220.00');
    expect(summary.textContent).toContain('50-minute text session');
  });

  it('says on every render that the session is written and promises no timing', () => {
    render(panel());

    expect(screen.getByRole('note').textContent).toMatch(/text only/);
    expect(screen.getByRole('note').textContent).toMatch(/no promise/);
  });

  it('reserves the chosen time, then leaves for the hosted payment', async () => {
    render(panel());

    chooseAndSubmit();

    await waitFor(() => expect(navigate).toHaveBeenCalledExactlyOnceWith(
      'https://checkout.test/cs_1',
    ));
    expect(api.apiCall).toHaveBeenNthCalledWith(1, '/api/bookings', {
      body: { slotId: 'ok', lengthMinutes: 25 },
    });
    expect(api.apiCall).toHaveBeenNthCalledWith(2, '/api/bookings/booking-1/checkout', {
      method: 'POST',
    });
    await waitFor(() =>
      expect(screen.getByText('This time is held for you while you pay.')).toBeTruthy());
    // The page is leaving; re-enabling the action would invite a second reservation.
    expect(screen.queryByRole('button', { name: 'Continue to payment' })).toBeNull();
  });

  it('says the time has just been taken rather than something went wrong', async () => {
    api.apiCall.mockResolvedValue({
      ok: false,
      error: { code: 'conflict', message: 'This time has just been taken. Choose another one.' },
    });
    render(panel());

    chooseAndSubmit();

    await waitFor(() =>
      expect(screen.getByText('This time is no longer available')).toBeTruthy());
    expect(navigate).not.toHaveBeenCalled();
  });

  it('says the reservation expired when the hold lapsed before checkout opened', async () => {
    api.apiCall.mockImplementation(async (path: string) =>
      path === '/api/bookings'
        ? { ok: true, data: { id: 'booking-1' } }
        : { ok: false, error: { code: 'conflict', message: 'This reservation has expired.' } },
    );
    render(panel());

    chooseAndSubmit();

    await waitFor(() => expect(screen.getByText('The reservation has expired')).toBeTruthy());
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each([
    ['reservation', '/api/bookings'],
    ['checkout', '/api/bookings/booking-1/checkout'],
  ])('reports an unexpected %s failure without guessing a recovery', async (_label, failing) => {
    api.apiCall.mockImplementation(async (path: string) =>
      path === failing
        ? { ok: false, error: { code: 'service_unavailable', message: 'Payments are down.' } }
        : { ok: true, data: { id: 'booking-1', url: 'https://checkout.test/cs_1' } },
    );
    render(panel());

    chooseAndSubmit();

    await waitFor(() =>
      expect(screen.getByText('Payment could not be confirmed')).toBeTruthy());
    expect(screen.getByText('Payments are down.')).toBeTruthy();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('sends a signed-out visitor to sign in and back to the same time', () => {
    render(panel({ signedInAsMentee: false }));

    fireEvent.click(screen.getByRole('button', { name: '09:00' }));
    fireEvent.click(screen.getByRole('button', { name: /25 minutes/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in to book' }));

    expect(router.push).toHaveBeenCalledExactlyOnceWith('/sign-in?returnTo=%2Fm%2Fada%3Fslot%3Dok');
    expect(api.apiCall).not.toHaveBeenCalled();
  });

  it('preselects the time carried back from sign-in', () => {
    render(panel({ initialSlotId: 'ok' }));

    expect(screen.getByRole('button', { name: '09:00' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('ignores a carried-back time the server will not accept', () => {
    render(panel({ initialSlotId: 'soon' }));

    expect(screen.getByRole('button', { name: '09:00' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('reports a refusal from the server without losing the choice', async () => {
    api.apiCall.mockResolvedValue({
      ok: false,
      error: { code: 'conflict', message: 'This time has just been taken. Choose another one.' },
    });
    render(panel());

    chooseAndSubmit();

    await waitFor(() =>
      expect(screen.getByText('This time has just been taken. Choose another one.')).toBeTruthy());
    expect(screen.getByRole('button', { name: '09:00' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('says a mentor without prices is not bookable instead of offering a choice', () => {
    render(panel({ prices: null }));

    expect(screen.getByRole('status').textContent).toBe(
      'Ada Lovelace is not taking bookings at the moment.',
    );
    expect(screen.queryByRole('button', { name: '09:00' })).toBeNull();
  });

  it('explains an empty calendar rather than showing nothing', () => {
    render(panel({ slots: [] }));

    expect(screen.getByRole('status').textContent).toMatch(/No sessions are available yet/);
  });

  it('does nothing when the action fires before both choices are made', async () => {
    render(panel({ initialSlotId: 'ok' }));

    // No length chosen, so no summary and therefore no action to press.
    expect(screen.queryByRole('button', { name: 'Continue to payment' })).toBeNull();
    expect(api.apiCall).not.toHaveBeenCalled();
  });
});
