import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { BookingScreens, type BookingScreensProps } from './BookingScreens';
import { DEMO_NOW, type Slot } from './flow';
afterEach(cleanup);
const future: Slot = { id: 'available', start: new Date(DEMO_NOW + 2 * 60 * 60_000).toISOString() };
const props: BookingScreensProps = { mentorName: 'Daniel Ortiz', slots: [future], selected: null, duration: 25, prices: { 25: 180, 50: 320 }, timeZone: 'Europe/Warsaw', signedIn: true, onSelect: vi.fn(), onDuration: vi.fn(), onTimeZone: vi.fn(), onOutcome: vi.fn(), conflict: 'slot-taken' };
const region = (container: HTMLElement, id: string) => within(container.querySelector<HTMLElement>(`#${id}`)!);
it.each([
  { slots: [] },
  { slots: [{ ...future, blockedReason: 'Booked' }] },
  { slots: [{ id: 'too-soon', start: new Date(DEMO_NOW + 60 * 60_000).toISOString() }] },
  { slots: [{ id: 'past', start: new Date(DEMO_NOW - 60 * 60_000).toISOString() }] },
])('recovers to the catalogue when no enabled future slots exist: %j', ({ slots }) => {
  const { container } = render(<BookingScreens {...props} slots={slots}/>);
  const choose = region(container, 's3');
  expect(choose.getByText('No times available right now')).toBeTruthy();
  expect(choose.getByText(/Daniel Ortiz has no published times/)).toBeTruthy();
  expect(choose.queryByRole('button', { name: 'Choose a time' })).toBeNull();
  expect(choose.queryByRole('button', { name: 'Continue' })).toBeNull();
  const onNavigate = vi.fn(); document.addEventListener('devmentor:navigate', onNavigate);
  try {
    fireEvent.click(choose.getByRole('button', { name: 'Browse other mentors' }));
    expect(onNavigate.mock.calls[0][0].detail).toBe('s19');
    fireEvent.click(region(container, 's2').getByRole('button', { name: 'Back to mentor profile' }));
    expect(onNavigate.mock.calls[1][0].detail).toBe('s1');
  } finally { document.removeEventListener('devmentor:navigate', onNavigate); }
});
it('guides selection without a self-link and retains the useful summary recovery', () => {
  const { container } = render(<BookingScreens {...props}/>);
  const choose = region(container, 's3');
  expect(choose.getByText('Select a time and length before continuing.')).toBeTruthy();
  expect(choose.queryByRole('button', { name: 'Choose a time' })).toBeNull();
  expect(choose.getByRole<HTMLButtonElement>('button', { name: 'Continue' }).disabled).toBe(true);
  const onNavigate = vi.fn(); document.addEventListener('devmentor:navigate', onNavigate);
  try {
    fireEvent.click(region(container, 's4').getByRole('button', { name: 'Choose a time' }));
    expect(onNavigate.mock.calls[0][0].detail).toBe('s3');
  } finally { document.removeEventListener('devmentor:navigate', onNavigate); }
  fireEvent.click(choose.getByRole('button', { name: '12:00' })); expect(props.onSelect).toHaveBeenCalledWith('available');
});
it('accepts the exact two-hour boundary, rejects a stale blocked selection and disables shorter lead times', () => {
  const soon = { id: 'soon', start: new Date(DEMO_NOW + 119 * 60_000).toISOString() };
  const booked = { ...future, id: 'booked', blockedReason: 'Booked' };
  const { container, rerender } = render(<BookingScreens {...props} slots={[soon, future, booked]} selected={booked}/>);
  const choose = region(container, 's3');
  expect(choose.getByRole<HTMLButtonElement>('button', { name: '11:59' }).disabled).toBe(true);
  expect(choose.getByRole<HTMLButtonElement>('button', { name: 'Continue' }).disabled).toBe(true);
  rerender(<BookingScreens {...props} selected={future}/>);
  expect(choose.getByRole<HTMLButtonElement>('button', { name: 'Continue' }).disabled).toBe(false);
  expect(choose.getByText('Your session with Daniel Ortiz')).toBeTruthy();
});
it('connects selection, sign-in, checkout and every payment recovery action', () => {
  const onSelect = vi.fn(); const onDuration = vi.fn(); const onTimeZone = vi.fn(); const onOutcome = vi.fn();
  const view = render(<BookingScreens {...props} mentorName={undefined} selected={future} signedIn={false} onSelect={onSelect} onDuration={onDuration} onTimeZone={onTimeZone} onOutcome={onOutcome}/>);
  const choose = region(view.container, 's3');
  expect(choose.getByText('Your session with Alex Laurent')).toBeTruthy();
  fireEvent.change(choose.getByRole('combobox', { name: 'Your timezone' }), { target: { value: 'UTC' } });
  expect(onTimeZone).toHaveBeenCalledWith('UTC');
  fireEvent.click(choose.getByRole('button', { name: /50 minutes PLN\s320/ })); expect(onDuration).toHaveBeenCalledWith(50);
  const onNavigate = vi.fn(); document.addEventListener('devmentor:navigate', onNavigate);
  const click = (id: string, name: string) => fireEvent.click(region(view.container, id).getByRole('button', { name }));
  try {
    click('s3', 'Continue'); expect(onNavigate.mock.lastCall?.[0].detail).toBe('s12');
    view.rerender(<BookingScreens {...props} selected={future}/>);
    click('s3', 'Continue'); expect(onNavigate.mock.lastCall?.[0].detail).toBe('s4');
    click('s4', 'Continue to checkout'); expect(onNavigate.mock.lastCall?.[0].detail).toBe('s14');
    click('s5', 'Check demo payment again'); expect(onNavigate.mock.lastCall?.[0].detail).toBe('s14');
    click('s5', 'Choose another time'); expect(onNavigate.mock.lastCall?.[0].detail).toBe('s3');
    click('s13', 'See available times'); expect(onNavigate.mock.lastCall?.[0].detail).toBe('s3');
    view.rerender(<BookingScreens {...props} selected={future} conflict="expired" onOutcome={onOutcome}/>);
    for (const [name, value] of [['Confirm demo payment', 'confirmed'], ['Payment failed', 'failed'], ['Slot taken', 'slot-taken'], ['Hold expired', 'expired']]) {
      click('s14', name); expect(onOutcome.mock.lastCall).toEqual([value]);
    }
  } finally { document.removeEventListener('devmentor:navigate', onNavigate); }
});
