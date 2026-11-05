// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { HomeClosingCta } from './HomeClosingCta';

afterEach(cleanup);

it('closes with the catalogue first and the account action after it', () => {
  const { container } = render(
    <HomeClosingCta
      mentorsHref="/mentors"
      account={{ label: 'Already have an account? Sign in', href: '/sign-in' }}
    />,
  );

  const actions = [...container.querySelector('.dm-home-closing-actions')!.children];
  expect(actions.map((action) => action.textContent)).toEqual([
    'Find your mentor',
    'Already have an account? Sign in',
  ]);
  expect(screen.getByRole('link', { name: 'Find your mentor' })).toHaveProperty(
    'pathname',
    '/mentors',
  );
  expect(screen.getByRole('link', { name: 'Already have an account? Sign in' })).toHaveProperty(
    'pathname',
    '/sign-in',
  );
});

it('offers the workspace instead when the visitor is signed in', () => {
  render(
    <HomeClosingCta mentorsHref="/mentors" account={{ label: 'Open my workspace', href: '/home' }} />,
  );

  expect(screen.getByRole('link', { name: 'Open my workspace' })).toHaveProperty(
    'pathname',
    '/home',
  );
  expect(screen.queryByText(/Already have an account/)).toBeNull();
});

it('names the section by its heading', () => {
  const { container } = render(
    <HomeClosingCta mentorsHref="/mentors" account={{ label: 'Sign in', href: '/sign-in' }} />,
  );

  expect(container.querySelector('section')!.getAttribute('aria-labelledby')).toBe(
    'home-closing-title',
  );
  expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(
    'Find a mentor for the problemyou are working on.',
  );
});
