// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { HOME_SESSION_FACTS, HomeHero } from './HomeHero';

afterEach(cleanup);

const illustration = <img src="/developer-mentoring.png" alt="" />;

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

it('renders the illustration the host supplies', () => {
  const { container } = render(
    <HomeHero mentorsHref="/mentors" illustration={<img src="/art.png" alt="" data-testid="art" />} />,
  );

  const art = container.querySelector('.dm-home-hero-art img');
  expect(art).toHaveProperty('dataset.testid', 'art');
  // Decorative: the hero's meaning is in the heading, not the picture.
  expect(art).toHaveProperty('alt', '');
});
