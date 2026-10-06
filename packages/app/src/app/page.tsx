import Image from 'next/image';
import { createLogger, withScope, type Session } from '@devmentor/core';
import {
  HomeClosingCta,
  HomeFooter,
  HomeHeader,
  HomeHero,
  HomeHowItWorks,
  HomeMentorBand,
  HomeSessionWalkthrough,
  initialsFor,
  type HomeAccountAction,
  type HomeMentorBandMentor,
} from '@devmentor/ui';
import { homeFor } from '../lib/home-for';
import { getPageSession } from '../lib/session';

/**
 * The public home page — E07, `.ai/specs/2026-10-06-home-page.md`.
 *
 * The sections themselves are design-system components in `@devmentor/ui`; this file is the
 * host, and it owns the three things only the app can decide: every destination, both forms
 * of the auth-aware account action, and which mentor the band introduces.
 *
 * **Dynamic, and it degrades instead of failing.** The page reads the session (for the
 * account action) and one published mentor (for the band), so it cannot be prerendered. Both
 * reads are wrapped: AGENTS.md requires the app to build and boot with no database
 * reachable, and this is the one page where a visitor arrives with no idea what DevMentor is.
 * Showing them the signed-out page without a mentor band beats showing them a 500.
 */
export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'DevMentor — work through your code with a mentor',
  description:
    'Discuss a problem in your code with another developer in a 25- or 50-minute text '
    + 'session. Your mentor writes up the answer so you can use it later.',
};

const MENTORS_HREF = '/mentors';
const SIGN_IN_HREF = '/sign-in';

/**
 * The account action, in the short form the header and footer use and the long form the
 * closing call to action uses.
 *
 * Two labels for one decision, rather than one label the closing section pads out: a visitor
 * who has read the whole page needs the question ("Already have an account?"), and a header
 * with four actions in it does not have room for it.
 */
export function accountActionsFor(session: Session | null): {
  short: HomeAccountAction;
  long: HomeAccountAction;
} {
  if (session === null) {
    return {
      short: { label: 'Sign in', href: SIGN_IN_HREF },
      long: { label: 'Already have an account? Sign in', href: SIGN_IN_HREF },
    };
  }
  const href = homeFor(session.roles);
  return {
    short: { label: 'My workspace', href },
    long: { label: 'Open my workspace', href },
  };
}

/**
 * The session, or `null` when it cannot be read.
 *
 * `getPageSession` deliberately throws on a corrupt role set or a deployment with no
 * `SESSION_SECRET`, and it reaches the database to compare `session_version`, so a visitor
 * holding a cookie while the database is down would otherwise get a 500 on the landing page.
 * Here that answer is wrong: the page is public, the session only picks a label, and the
 * signed-out page is correct for anybody we cannot identify. The guarded pages keep the
 * strict behavior, which is where it matters.
 *
 * `createLogger` rather than the scope's logger, as in the email-verification route: the
 * failure may be the container refusing to build at all.
 */
async function sessionOrNull(): Promise<Session | null> {
  try {
    return await getPageSession();
  } catch (error) {
    createLogger().warn(
      { err: error, route: '/' },
      'home page could not read the session; rendering the signed-out page',
    );
    return null;
  }
}

/**
 * The mentor the band introduces, or `null` when there is none to introduce.
 *
 * `listPublished(null)` is the same published, bookable set `/mentors` shows, ordered by most
 * recent published availability — so the first entry is the mentor whose times were most
 * recently opened, which is the most useful one to feature and needs no new "featured" field
 * on the profile. Reusing the list rather than adding a service method also means the home
 * page can never show a mentor the catalogue would hide.
 *
 * An empty list and a failed read answer the same way, and that is deliberate: the band is
 * omitted, the rest of the page stands on its own, and nothing invents a person to fill the
 * space.
 */
export async function featuredMentor(): Promise<HomeMentorBandMentor | null> {
  try {
    const published = await withScope(({ mentorProfileService }) =>
      mentorProfileService.listPublished(null),
    );
    const mentor = published[0];
    if (mentor === undefined) {
      return null;
    }
    return {
      name: mentor.displayName,
      initials: initialsFor(mentor.displayName),
      bio: mentor.bio,
      stacks: [...mentor.stackTags],
      profileHref: `/m/${mentor.slug}`,
    };
  } catch (error) {
    createLogger().warn(
      { err: error, route: '/' },
      'home page could not read a published mentor; rendering without the mentor band',
    );
    return null;
  }
}

export default async function Home() {
  // Concurrently, not in sequence: the session and the featured mentor are independent, and
  // this is the page a stranger waits on before they know what the product is.
  const [session, mentor] = await Promise.all([sessionOrNull(), featuredMentor()]);
  const account = accountActionsFor(session);

  return <div className="dm-home">
    <HomeHeader
      homeHref="/"
      mentorsHref={MENTORS_HREF}
      account={account.short}
      showMentorLink={mentor !== null}
    />
    <main>
      <HomeHero
        mentorsHref={MENTORS_HREF}
        illustration={<Image
          src="/developer-mentoring.webp"
          alt=""
          width={1280}
          height={853}
          priority
          sizes="(max-width: 760px) 100vw, 640px"
        />}
      />
      <HomeSessionWalkthrough mentorsHref={MENTORS_HREF} />
      {mentor !== null && <HomeMentorBand mentor={mentor} />}
      <HomeHowItWorks />
      <HomeClosingCta mentorsHref={MENTORS_HREF} account={account.long} />
    </main>
    <HomeFooter mentorsHref={MENTORS_HREF} account={account.short} />
  </div>;
}
