// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { HOME_SESSION_FACTS, HomeHero } from './HomeHero';

afterEach(cleanup);

// A stand-in for the host's `next/image` element: the hero only renders what it is handed,
// and `@devmentor/ui` cannot import `next` to render the real thing here.
const illustration = <span data-testid="illustration" />;

it('leads with what a mentor does for you and one way to start', () => {
  render(<HomeHero mentorsHref="/mentors" illustration={illustration} />);

  const heading = screen.getByRole('heading', { level: 1 });
  expect(heading.textContent).toBe('Work through your codewith a mentor.');
  expect(screen.getByRole('link', { name: 'Find your mentor' })).toHaveProperty(
    'pathname',
    '/mentors',
  );
  // One action in the hero: the account action lives in the header.
  expect(screen.getAllByRole('link')).toHaveLength(1);
});

it('states the three session facts as separate chips', () => {
  render(<HomeHero mentorsHref="/mentors" illustration={illustration} />);

  const facts = screen.getByRole('group', { name: 'Session format' });
  expect([...facts.children].map((chip) => chip.textContent)).toEqual([
    '1:1 text sessions',
    '25 or 50 minutes',
    'Written answer included',
  ]);
  // R03 and R14: text sessions, two named lengths, no promise about timing.
  expect(facts.textContent).toMatch(/text sessions/);
  expect(facts.textContent).toMatch(/25 or 50 minutes/);
  expect(facts.textContent).not.toMatch(/video|call|within|instantly/i);
  // The confirmed design rules forbid dots between inline facts.
  expect(facts.textContent).not.toMatch(/[·•]/);
});

it('gives every chip a decorative icon the label does not depend on', () => {
  render(<HomeHero mentorsHref="/mentors" illustration={illustration} />);

  const facts = screen.getByRole('group', { name: 'Session format' });
  expect(facts.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(
    HOME_SESSION_FACTS.length,
  );
});

it('renders the illustration the host supplies, in its own slot', () => {
  const { container } = render(<HomeHero mentorsHref="/mentors" illustration={illustration} />);

  const slot = container.querySelector('.dm-home-hero-art');
  expect(slot!.children).toHaveLength(1);
  expect(slot!.firstElementChild).toHaveProperty('dataset.testid', 'illustration');
});
