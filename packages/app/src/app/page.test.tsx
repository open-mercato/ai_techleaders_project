import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Cradle, Session } from '@devmentor/core';
import {
  HomeClosingCta,
  HomeFooter,
  HomeHeader,
  HomeHero,
  HomeMentorBand,
  HomeSessionWalkthrough,
} from '@devmentor/ui';
import { elements } from '../test/element-tree';

const state = vi.hoisted(() => ({
  listPublished: vi.fn(),
  getPageSession: vi.fn(),
  warn: vi.fn(),
  scopeFails: false,
}));

vi.mock('@devmentor/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@devmentor/core')>()),
  createLogger: () => ({ warn: state.warn }),
  withScope: async (run: (cradle: Cradle) => unknown) => {
    if (state.scopeFails) {
      throw new Error('no database');
    }
    return run({
      mentorProfileService: { listPublished: state.listPublished },
    } as unknown as Cradle);
  },
}));

vi.mock('../lib/session', () => ({ getPageSession: state.getPageSession }));

const { accountActionsFor, default: Home, featuredMentor } = await import('./page');

const mentor = {
  slug: 'ada-lovelace',
  displayName: 'Ada Lovelace',
  bio: 'I help developers simplify complex types.',
  stackTags: ['TypeScript', 'React'],
  prices: { price25Cents: 12_000, price50Cents: 22_000, currency: 'PLN' },
  nextAvailableAt: '2026-10-20T09:00:00.000Z',
};

function propsOf<T>(tree: Awaited<ReturnType<typeof Home>>, component: T) {
  return elements(tree).find((element) => element.type === component)?.props as
    | Record<string, unknown>
    | undefined;
}

beforeEach(() => {
  vi.clearAllMocks();
  state.scopeFails = false;
  state.getPageSession.mockResolvedValue(null);
  state.listPublished.mockResolvedValue([mentor]);
});

describe('the public home page', () => {
  it('sends every call to action to the mentor catalogue', async () => {
    const tree = await Home();

    expect(propsOf(tree, HomeHeader)!.mentorsHref).toBe('/mentors');
    expect(propsOf(tree, HomeHero)!.mentorsHref).toBe('/mentors');
    expect(propsOf(tree, HomeSessionWalkthrough)!.mentorsHref).toBe('/mentors');
    expect(propsOf(tree, HomeClosingCta)!.mentorsHref).toBe('/mentors');
    expect(propsOf(tree, HomeFooter)!.mentorsHref).toBe('/mentors');
  });

  it('offers sign-in to a visitor with no session', async () => {
    const tree = await Home();

    expect(propsOf(tree, HomeHeader)!.account).toEqual({ label: 'Sign in', href: '/sign-in' });
    expect(propsOf(tree, HomeFooter)!.account).toEqual({ label: 'Sign in', href: '/sign-in' });
    expect(propsOf(tree, HomeClosingCta)!.account).toEqual({
      label: 'Already have an account? Sign in',
      href: '/sign-in',
    });
  });

  it('offers the role home to a visitor who is signed in', async () => {
    state.getPageSession.mockResolvedValue({ roles: ['mentor'] } as unknown as Session);

    const tree = await Home();

    expect(propsOf(tree, HomeHeader)!.account).toEqual({ label: 'My workspace', href: '/mentor' });
    expect(propsOf(tree, HomeClosingCta)!.account).toEqual({
      label: 'Open my workspace',
      href: '/mentor',
    });
  });

  it('introduces the first published mentor, with a link to their real page', async () => {
    const tree = await Home();

    expect(state.listPublished).toHaveBeenCalledExactlyOnceWith(null);
    expect(propsOf(tree, HomeMentorBand)!.mentor).toEqual({
      name: 'Ada Lovelace',
      initials: 'AL',
      bio: 'I help developers simplify complex types.',
      stacks: ['TypeScript', 'React'],
      profileHref: '/m/ada-lovelace',
    });
    expect(propsOf(tree, HomeHeader)!.showMentorLink).toBe(true);
  });

  it('omits the band rather than inventing a mentor when none is published', async () => {
    state.listPublished.mockResolvedValue([]);

    const tree = await Home();

    expect(propsOf(tree, HomeMentorBand)).toBeUndefined();
    // No band means no anchor, so the header must not offer a link to it.
    expect(propsOf(tree, HomeHeader)!.showMentorLink).toBe(false);
    // The rest of the page still explains the product and still routes to the catalogue.
    expect(propsOf(tree, HomeHero)).toBeDefined();
    expect(state.warn).not.toHaveBeenCalled();
  });

  it('renders without the band when the database is unreachable, and says so in the log', async () => {
    state.scopeFails = true;

    const tree = await Home();

    expect(propsOf(tree, HomeMentorBand)).toBeUndefined();
    expect(propsOf(tree, HomeHero)).toBeDefined();
    expect(state.warn).toHaveBeenCalledOnce();
    expect(state.warn.mock.calls[0]![1]).toMatch(/without the mentor band/);
  });

  it('renders the signed-out page when the session cannot be read', async () => {
    state.getPageSession.mockRejectedValue(new Error('no SESSION_SECRET'));

    const tree = await Home();

    expect(propsOf(tree, HomeHeader)!.account).toEqual({ label: 'Sign in', href: '/sign-in' });
    expect(state.warn).toHaveBeenCalledOnce();
    expect(state.warn.mock.calls[0]![1]).toMatch(/signed-out page/);
  });

  it('serves the hero illustration as a decorative, prioritized image', async () => {
    const tree = await Home();

    const illustration = (propsOf(tree, HomeHero)! as { illustration: { props: unknown } })
      .illustration;
    expect(illustration.props).toMatchObject({
      src: '/developer-mentoring.webp',
      alt: '',
      priority: true,
    });
  });

  it('is dynamic, because it reads the session and a published mentor', async () => {
    const { dynamic, metadata } = await import('./page');

    expect(dynamic).toBe('force-dynamic');
    expect(metadata.title).toMatch(/DevMentor/);
    // The placeholder's developer plumbing is gone from the page's own description.
    expect(metadata.description).toMatch(/text/);
  });
});

describe('accountActionsFor', () => {
  it('answers both forms of the same decision', () => {
    expect(accountActionsFor(null).short.label).toBe('Sign in');
    expect(accountActionsFor(null).long.label).toBe('Already have an account? Sign in');
    expect(accountActionsFor({ roles: ['operator'] } as unknown as Session).short).toEqual({
      label: 'My workspace',
      href: '/admin',
    });
  });
});

describe('featuredMentor', () => {
  it('is null when the published list is empty', async () => {
    state.listPublished.mockResolvedValue([]);

    expect(await featuredMentor()).toBeNull();
  });

  it('takes the first entry, which is the most recently available mentor', async () => {
    state.listPublished.mockResolvedValue([mentor, { ...mentor, slug: 'second' }]);

    expect((await featuredMentor())!.profileHref).toBe('/m/ada-lovelace');
  });
});
