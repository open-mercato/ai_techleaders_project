// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { HomeSessionWalkthrough } from './HomeSessionWalkthrough';

afterEach(cleanup);

beforeEach(() => {
  render(<HomeSessionWalkthrough mentorsHref="/mentors" />);
});

it('shows a text session, never a call', () => {
  const conversation = screen.getByRole('region', { name: 'Example mentoring conversation' });

  expect(screen.getByText('An example text session')).not.toBeNull();
  expect(conversation.textContent).toMatch(/Text session/);
  // R03 and N01: nothing on this page may suggest audio or video. "callers" is the example's
  // own word for API consumers, so the guard matches a spoken call rather than the substring.
  expect(conversation.textContent).not.toMatch(/\b(video|audio|meeting|calls?)\b/i);
});

it('names the two sides of the example by role, not by invented people', () => {
  const conversation = screen.getByRole('region', { name: 'Example mentoring conversation' });

  expect(conversation.textContent).toMatch(/Your mentor/);
  expect(conversation.textContent).toMatch(/You/);
  // A fabricated mentor on a production page reads as a claim that they are bookable.
  expect(conversation.textContent).not.toMatch(/Alex|Laurent|Jordan/);
});

it('keeps the example code reachable by keyboard', () => {
  const code = screen.getByRole('region', { name: 'Example TypeScript result type' });

  expect(code.tagName).toBe('PRE');
  expect(code.getAttribute('tabindex')).toBe('0');
  expect(code.textContent).toMatch(/ok: true; data: T/);
});

it('says the written answer is kept and the note stays private', () => {
  const answer = screen.getByRole('region', { name: 'Example written answer' });

  expect(answer.textContent).toMatch(/Your written answer/);
  expect(answer.textContent).toMatch(/Your note stays private/);
  // D20: the note is approved by the mentee and published nowhere.
  expect(screen.getByText('Approving your note keeps it private.')).not.toBeNull();
  expect(answer.textContent).not.toMatch(/publish|public/i);
});

it('sends the section action to the mentor catalogue', () => {
  expect(screen.getByRole('link', { name: 'See mentor profiles' })).toHaveProperty(
    'pathname',
    '/mentors',
  );
});

it('lists what a session includes without promising when an answer arrives', () => {
  const items = screen.getAllByRole('listitem').map((item) => item.textContent);

  expect(items).toEqual([
    'Work on your own code example',
    'Ask why a change works and what to try next',
    'Choose the session length and ask for the pace you need',
    'A written explanation with code examples',
    'A private note of the decisions you reached',
    'A chance to request changes before approving the note',
  ]);
  // R14: no screen may suggest how quickly an answer arrives.
  expect(items.join(' ')).not.toMatch(/within|instantly|same day|hours/i);
});
