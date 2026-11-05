// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { SlotTime } from './SlotTime';

afterEach(cleanup);

const startsAt = '2026-09-10T18:00:00.000Z';

it('renders an owner slot through LocalTime without a public state', () => {
  render(<SlotTime startsAt={startsAt} />);
  expect(screen.getByRole('time').getAttribute('datetime')).toBe(startsAt);
  expect(screen.queryByText('Available')).toBeNull();
  expect(screen.queryByText(/less than two hours/)).toBeNull();
});

it('marks a slot at or beyond the server lead-time boundary as available', () => {
  render(<SlotTime startsAt={startsAt} meetsLeadTime />);
  expect(screen.getByRole('status').textContent).toBe('Available');
});

it('explains why a slot beyond the cutoff is unavailable', () => {
  render(<SlotTime startsAt={startsAt} meetsLeadTime={false} />);
  expect(screen.getByRole('status').textContent)
    .toBe('Unavailable because this time starts in less than two hours.');
});

it('says a booked time is unavailable instead of calling it available (#74)', () => {
  render(<SlotTime startsAt={startsAt} meetsLeadTime booked />);
  expect(screen.getByRole('status').textContent)
    .toBe('Unavailable because this time is already booked.');
});

it('gives the lead-time reason first when a time is both too soon and booked', () => {
  render(<SlotTime startsAt={startsAt} meetsLeadTime={false} booked />);
  expect(screen.getByRole('status').textContent)
    .toBe('Unavailable because this time starts in less than two hours.');
});
