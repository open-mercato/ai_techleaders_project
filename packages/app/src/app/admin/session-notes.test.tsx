// @vitest-environment jsdom
import type { NoteDeclineCountDto } from '@devmentor/core';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  REPEATED_DECLINE_THRESHOLD,
  SESSION_NOTES_EMPTY_COPY,
  SessionNotes,
  startedLabel,
} from './session-notes';

afterEach(cleanup);

function row(overrides: Partial<NoteDeclineCountDto> = {}): NoteDeclineCountDto {
  return {
    bookingId: 'b1',
    mentorName: 'Alex Laurent',
    menteeName: 'Jamie Chen',
    startsAt: '2026-09-14T16:05:00.000Z',
    declineCount: 1,
    ...overrides,
  };
}

describe('startedLabel', () => {
  it('names the date, the time and the zone, with no dot or middle dot', () => {
    expect(startedLabel('2026-09-14T16:05:00.000Z')).toBe('14 September 2026 at 16:05 UTC');
    expect(startedLabel('2026-09-14T16:05:00.000Z')).not.toMatch(/[·•]/);
  });
});

describe('SessionNotes', () => {
  it('says so when no note was declined', () => {
    render(<SessionNotes counts={[]} />);

    expect(screen.getByText(SESSION_NOTES_EMPTY_COPY)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('lists each session with its count, and flags a repeat decline', () => {
    render(<SessionNotes counts={[
      row({ bookingId: 'b2', menteeName: 'Lee Park', declineCount: REPEATED_DECLINE_THRESHOLD }),
      row(),
    ]} />);

    const rows = screen.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('2 times')).toBeTruthy();
    expect(within(rows[0]!).getByText('Declined more than once')).toBeTruthy();
    expect(within(rows[0]!).getByText('Lee Park')).toBeTruthy();
    expect(within(rows[1]!).getByText('1 time')).toBeTruthy();
    expect(within(rows[1]!).queryByText('Declined more than once')).toBeNull();
    expect(screen.getAllByText('14 September 2026 at 16:05 UTC')).toHaveLength(2);
  });

  it('carries numbers and names only, never a note or a comment', () => {
    const { container } = render(<SessionNotes counts={[row()]} />);

    expect(container.textContent).not.toMatch(/comment|body/i);
    expect(container.querySelector('textarea, input, a')).toBeNull();
  });
});
