import type { Meta, StoryObj } from '@storybook/react-vite';
import { HomeClosingCta } from './HomeClosingCta';
import { HomeFooter } from './HomeFooter';
import { HomeHeader } from './HomeHeader';
import { HomeHero } from './HomeHero';
import { HomeHowItWorks } from './HomeHowItWorks';
import { HomeMentorBand, type HomeMentorBandMentor } from './HomeMentorBand';
import { HomeSessionWalkthrough } from './HomeSessionWalkthrough';
import type { HomeAccountAction } from './home-links';

const MENTORS_HREF = '/mentors';

const signedOut = {
  account: { label: 'Sign in', href: '/sign-in' },
  closing: { label: 'Already have an account? Sign in', href: '/sign-in' },
};

const signedIn = {
  account: { label: 'My workspace', href: '/mentor' },
  closing: { label: 'Open my workspace', href: '/mentor' },
};

const mentor: HomeMentorBandMentor = {
  name: 'Alex Laurent',
  initials: 'AL',
  bio: 'I help developers simplify complex types, decide where code belongs and work through '
    + 'architecture choices.',
  stacks: ['TypeScript', 'React', 'API design'],
  profileHref: '/m/alex-laurent',
};

/**
 * The illustration is a slot, so this story supplies the one the host would. The published
 * page serves it through `next/image`; Storybook serves a 640px copy from `.storybook/public`.
 */
// eslint-disable-next-line @next/next/no-img-element -- Storybook has no Next runtime, and `@devmentor/ui` must not import `next/image`; the app page uses it for the published hero.
const illustration = <img src="/developer-mentoring.webp" width={1536} height={1024} alt="" fetchPriority="high" />;

function HomePage({
  account,
  closing,
  featuredMentor,
}: {
  account: HomeAccountAction;
  closing: HomeAccountAction;
  featuredMentor: HomeMentorBandMentor | null;
}) {
  return <div className="dm-home">
    <HomeHeader
      homeHref="/"
      mentorsHref={MENTORS_HREF}
      account={account}
      showMentorLink={featuredMentor !== null}
    />
    <main>
      <HomeHero mentorsHref={MENTORS_HREF} illustration={illustration} />
      <HomeSessionWalkthrough mentorsHref={MENTORS_HREF} />
      {featuredMentor !== null && <HomeMentorBand mentor={featuredMentor} />}
      <HomeHowItWorks />
      <HomeClosingCta mentorsHref={MENTORS_HREF} account={closing} />
    </main>
    <HomeFooter mentorsHref={MENTORS_HREF} account={account} />
  </div>;
}

const meta = {
  title: 'Product/Home page',
  component: HomePage,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The public home page (E07), composed exactly as `packages/app/src/app/page.tsx` '
          + 'composes it. The host owns every destination and both forms of the account '
          + 'action, which is why these sections have no session logic and almost no '
          + 'branches. The mentor band is a real published mentor or nothing at all: the '
          + 'reviewed prototype featured a fictional mentor with fictional reviews, and a '
          + 'production page cannot carry the prototype’s on-screen "fictional" label.',
      },
    },
  },
  args: { ...signedOut, featuredMentor: mentor },
} satisfies Meta<typeof HomePage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SignedOut: Story = {
  parameters: {
    docs: {
      description: {
        story: 'What a first-time visitor sees. The account action offers sign-in; every other '
          + 'action leads to the mentor catalogue.',
      },
    },
  },
};

export const SignedIn: Story = {
  args: signedIn,
  parameters: {
    docs: {
      description: {
        story: 'The same page for somebody who already has an account. Only the account action '
          + 'changes — in the header, the footer and the closing pair — and it points at the '
          + 'role home `homeFor(roles)` returns.',
      },
    },
  },
};

export const WithoutAPublishedMentor: Story = {
  args: { featuredMentor: null },
  parameters: {
    docs: {
      description: {
        story: 'Before the first mentor publishes, and whenever the database is unreachable, the '
          + 'band is omitted rather than filled with a placeholder person. The page still '
          + 'explains the product and still routes to the catalogue.',
      },
    },
  },
};

export const Narrow: Story = {
  globals: { viewport: { value: 'mobile1' } },
  parameters: {
    docs: {
      description: {
        story: 'At a phone width the section links leave the header, the fact chips wrap, the '
          + 'feature rows become one column with the copy first, and the three steps put their '
          + 'number beside the text.',
      },
    },
  },
};
