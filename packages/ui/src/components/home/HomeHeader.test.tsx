// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { HomeHeader } from './HomeHeader';
import { HOME_SECTION_IDS } from './home-links';

afterEach(cleanup);

const signedOut = { label: 'Sign in', href: '/sign-in' };

it('points the wordmark and the primary action at the destinations it is given', () => {
  render(<HomeHeader homeHref="/" mentorsHref="/mentors" account={signedOut} showMentorLink />);

  expect(screen.getByRole('link', { name: /DevMentor/ })).toHaveProperty('pathname', '/');
  expect(screen.getByRole('link', { name: 'Find your mentor' })).toHaveProperty(
    'pathname',
    '/mentors',
  );
});

it('navigates in the page with real anchors rather than script', () => {
  render(<HomeHeader homeHref="/" mentorsHref="/mentors" account={signedOut} showMentorLink />);

  expect(screen.getByRole('link', { name: 'How it works' })).toHaveProperty(
    'hash',
    `#${HOME_SECTION_IDS.howItWorks}`,
  );
  expect(screen.getByRole('link', { name: 'Meet a mentor' })).toHaveProperty(
    'hash',
    `#${HOME_SECTION_IDS.mentor}`,
  );
  // Every action is a link: the header renders no button for the page to hydrate.
  expect(screen.queryAllByRole('button')).toHaveLength(0);
});

it('renders the account action it is handed, signed out or signed in', () => {
  const { unmount } = render(
    <HomeHeader homeHref="/" mentorsHref="/mentors" account={signedOut} showMentorLink />,
  );
  expect(screen.getByRole('link', { name: 'Sign in' })).toHaveProperty('pathname', '/sign-in');
  unmount();

  render(
    <HomeHeader homeHref="/" mentorsHref="/mentors" account={{ label: 'My workspace', href: '/mentor' }} showMentorLink />,
  );
  expect(screen.getByRole('link', { name: 'My workspace' })).toHaveProperty('pathname', '/mentor');
  expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
});

it('names its navigation so a screen reader can skip it', () => {
  render(<HomeHeader homeHref="/" mentorsHref="/mentors" account={signedOut} showMentorLink />);

  expect(screen.getByRole('navigation', { name: 'Main navigation' })).not.toBeNull();
});

it('leaves out the mentor link when the page has no mentor band to jump to', () => {
  render(
    <HomeHeader homeHref="/" mentorsHref="/mentors" account={signedOut} showMentorLink={false} />,
  );

  expect(screen.queryByRole('link', { name: 'Meet a mentor' })).toBeNull();
  // The other section link still has its target, so it stays.
  expect(screen.getByRole('link', { name: 'How it works' })).not.toBeNull();
});
