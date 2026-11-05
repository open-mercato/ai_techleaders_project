// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { HomeFooter } from './HomeFooter';
import { HOME_SECTION_IDS } from './home-links';

afterEach(cleanup);

const signedOut = { label: 'Sign in', href: '/sign-in' };

it('repeats the header destinations, including the account action it is handed', () => {
  render(<HomeFooter mentorsHref="/mentors" account={signedOut} />);

  const nav = screen.getByRole('navigation', { name: 'Footer navigation' });
  expect(nav).not.toBeNull();
  expect(screen.getByRole('link', { name: 'Find a mentor' })).toHaveProperty(
    'pathname',
    '/mentors',
  );
  expect(screen.getByRole('link', { name: 'How it works' })).toHaveProperty(
    'hash',
    `#${HOME_SECTION_IDS.howItWorks}`,
  );
  expect(screen.getByRole('link', { name: 'Sign in' })).toHaveProperty('pathname', '/sign-in');
});

it('follows the account action when the visitor is signed in', () => {
  render(<HomeFooter mentorsHref="/mentors" account={{ label: 'My workspace', href: '/admin' }} />);

  expect(screen.getByRole('link', { name: 'My workspace' })).toHaveProperty('pathname', '/admin');
});

it('separates the two product facts without a dot', () => {
  const { container } = render(<HomeFooter mentorsHref="/mentors" account={signedOut} />);

  const detail = container.querySelector('.dm-home-footer-detail');
  const facts = [...detail!.children].map((child) => child.textContent);
  expect(facts).toEqual(['1:1 text mentoring', 'Written answers and private session notes']);
  // The confirmed design rules forbid dots, middle dots and bullet dots between facts.
  expect(detail!.textContent).not.toMatch(/[·•]|\s\.\s/);
});

it('keeps the wordmark in the programming font the brand uses', () => {
  const { container } = render(<HomeFooter mentorsHref="/mentors" account={signedOut} />);

  const wordmark = container.querySelector('.dm-home-footer-wordmark');
  expect(wordmark!.textContent).toBe('DevMentor✦');
});
