// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { HOME_STEPS, HomeHowItWorks } from './HomeHowItWorks';
import { HOME_SECTION_IDS } from './home-links';

afterEach(cleanup);

it('lists the three steps in the order a mentee takes them', () => {
  render(<HomeHowItWorks />);

  const steps = screen.getAllByRole('listitem');
  expect(steps).toHaveLength(3);
  expect(steps.map((step) => step.querySelector('h3')!.textContent)).toEqual([
    'Choose a mentor',
    'Choose a time',
    'Discuss your code',
  ]);
  expect(steps[1]!.textContent).toMatch(/25 or 50 minutes/);
});

it('numbers the steps decoratively, leaving the order to the list', () => {
  render(<HomeHowItWorks />);

  const numbers = screen
    .getAllByRole('listitem')
    .map((step) => step.querySelector('.dm-home-step-number')!);
  expect(numbers.map((number) => number.textContent)).toEqual(['01', '02', '03']);
  // An <ol> already announces the position; announcing "01" as well says it twice.
  expect(numbers.every((number) => number.getAttribute('aria-hidden') === 'true')).toBe(true);
  expect(screen.getByRole('list').tagName).toBe('OL');
});

it('anchors the section so the header and footer links can reach it', () => {
  const { container } = render(<HomeHowItWorks />);

  expect(container.querySelector(`#${HOME_SECTION_IDS.howItWorks}`)!.textContent).toBe(
    'Book a session for your question.',
  );
  expect(container.querySelector('section')!.getAttribute('aria-labelledby')).toBe(
    HOME_SECTION_IDS.howItWorks,
  );
});

it('promises nothing about how soon an answer arrives', () => {
  const copy = HOME_STEPS.map((step) => `${step.title} ${step.detail}`).join(' ');

  // R14, and N01: no timing promise and no suggestion of a call.
  expect(copy).not.toMatch(/\b(within|instantly|immediately|video|audio|calls?)\b/i);
});

it('marks its heading as an anchor target so a jump clears the header', () => {
  const { container } = render(<HomeHowItWorks />);

  // The scroll offset is keyed on this class rather than on the id, so the id can be
  // renamed in home-links.ts without silently breaking the offset.
  expect(container.querySelector(`#${HOME_SECTION_IDS.howItWorks}`)!.classList)
    .toContain('dm-home-anchor');
});
