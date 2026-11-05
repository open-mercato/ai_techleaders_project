// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { HomeMentorBand } from './HomeMentorBand';
import { HOME_SECTION_IDS } from './home-links';

afterEach(cleanup);

const mentor = {
  name: 'Ada Nowak',
  initials: 'AN',
  bio: 'I help developers simplify complex types and decide where code belongs.',
  stacks: ['TypeScript', 'React'],
  profileHref: '/m/ada-nowak',
};

it('introduces the mentor it is given and links to their real page', () => {
  render(<HomeMentorBand mentor={mentor} />);

  expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('Ada Nowak');
  expect(screen.getByText(mentor.bio)).not.toBeNull();
  expect(screen.getByRole('link', { name: 'Meet Ada Nowak' })).toHaveProperty(
    'pathname',
    '/m/ada-nowak',
  );
});

it('shows the mentor stacks as technology chips', () => {
  render(<HomeMentorBand mentor={mentor} />);

  const chips = screen.getByRole('list', { name: 'Technology stacks' });
  expect([...chips.children].map((chip) => chip.textContent)).toEqual(['TypeScript', 'React']);
});

it('carries no rating, review or star (N02 as narrowed by D26)', () => {
  const { container } = render(<HomeMentorBand mentor={mentor} />);

  expect(container.textContent).not.toMatch(/review|rating|out of 5|★/i);
  // And nothing claims the mentor is an example or a demo: they are a real published mentor.
  expect(container.textContent).not.toMatch(/fictional|example mentor|demo/i);
  expect(container.textContent).toMatch(/Published mentor/);
});

it('anchors the section so the header link can reach it', () => {
  const { container } = render(<HomeMentorBand mentor={mentor} />);

  const heading = container.querySelector(`#${HOME_SECTION_IDS.mentor}`);
  expect(heading!.tagName).toBe('H2');
  expect(container.querySelector('section')!.getAttribute('aria-labelledby')).toBe(
    HOME_SECTION_IDS.mentor,
  );
});

it('marks its heading as an anchor target so a jump clears the header', () => {
  const { container } = render(<HomeMentorBand mentor={mentor} />);

  expect(container.querySelector(`#${HOME_SECTION_IDS.mentor}`)!.classList)
    .toContain('dm-home-anchor');
});
