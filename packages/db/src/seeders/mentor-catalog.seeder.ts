import type { EntityManager } from '@mikro-orm/core';
import { Seeder } from '@mikro-orm/seeder';
import { MentorProfile, type IMentorProfile } from '../entities/mentors/mentor-profile.entity';
import { Slot } from '../entities/availability/slot.entity';
import { User } from '../entities/auth/user.entity';
import { SEED_PASSWORD_HASH } from './seed-password';

/**
 * The fixture key. A domain no real sign-up uses identifies a row this seeder owns, so a
 * re-run reconciles exactly these users and nobody else's.
 */
export const CATALOG_EMAIL_DOMAIN = 'catalog.devmentor.test';

/** How many days ahead, counted from tomorrow (UTC), each mentor gets slots for. */
export const CATALOG_SLOT_DAYS = 14;

type CatalogStackTag = 'TypeScript' | 'React' | 'Python' | 'AI agents';

export interface CatalogMentor {
  slug: string;
  displayName: string;
  headline: string;
  bio: string;
  yearsOfExperience: number;
  publicWorkUrl: string;
  stackTags: readonly CatalogStackTag[];
  price25Cents: number;
  price50Cents: number;
  /** UTC weekdays with availability, `0` = Sunday. */
  weekdays: readonly number[];
  /** UTC start hours on those days. All are 06:00 or later (see the lead-time note below). */
  hoursUtc: readonly number[];
}

/**
 * Prices sit inside the default `PLATFORM_PRICE_BOUNDS` (25 min: 9 000–60 000, 50 min:
 * 18 000–120 000 cents). Zofia is on the lower bound and Jan on the upper one, so the
 * catalogue shows both ends of the range.
 */
export const CATALOG_MENTORS: readonly CatalogMentor[] = [
  {
    slug: 'maja-kowalska',
    displayName: 'Maja Kowalska',
    headline: 'Frontend lead, design systems in React and TypeScript',
    bio: 'I lead a frontend team that maintains a shared React component library used by six product teams. Bring a component API, a slow page or a migration plan and we will work through it.',
    yearsOfExperience: 10,
    publicWorkUrl: 'https://github.com/example-maja',
    stackTags: ['TypeScript', 'React'],
    price25Cents: 15_000,
    price50Cents: 28_000,
    weekdays: [1, 3, 5],
    hoursUtc: [8, 9, 16],
  },
  {
    slug: 'tomasz-nowak',
    displayName: 'Tomasz Nowak',
    headline: 'Builds LLM agents and the Python services behind them',
    bio: 'I build tool-calling agents and retrieval pipelines in Python, and I spend most of my time on evaluation and failure handling. Good for reviewing an agent design before you commit to it.',
    yearsOfExperience: 8,
    publicWorkUrl: 'https://github.com/example-tomasz',
    stackTags: ['Python', 'AI agents'],
    price25Cents: 20_000,
    price50Cents: 38_000,
    weekdays: [2, 4],
    hoursUtc: [10, 11, 17, 18],
  },
  {
    slug: 'olena-shevchenko',
    displayName: 'Olena Shevchenko',
    headline: 'React developer, accessibility and forms',
    bio: 'I work on form-heavy React applications and fix accessibility issues found in audits. I can review a screen with you, show what a screen reader announces and how to change it.',
    yearsOfExperience: 6,
    publicWorkUrl: 'https://github.com/example-olena',
    stackTags: ['React'],
    price25Cents: 12_000,
    price50Cents: 22_000,
    weekdays: [1, 2, 3, 4, 5],
    hoursUtc: [7, 15],
  },
  {
    slug: 'daniel-okafor',
    displayName: 'Daniel Okafor',
    headline: 'Staff engineer, TypeScript backends and API design',
    bio: 'I design Node.js and TypeScript services that several teams depend on. Bring an API contract, a type that keeps leaking or a module boundary you are unsure about.',
    yearsOfExperience: 14,
    publicWorkUrl: 'https://github.com/example-daniel',
    stackTags: ['TypeScript'],
    price25Cents: 30_000,
    price50Cents: 56_000,
    weekdays: [2, 4, 6],
    hoursUtc: [12, 13],
  },
  {
    slug: 'zofia-wisniewska',
    displayName: 'Zofia Wiśniewska',
    headline: 'Python developer, data pipelines and testing',
    bio: 'I write and test data pipelines in Python with pytest and type hints. A good fit if you are early in your career and want feedback on code you wrote this week.',
    yearsOfExperience: 4,
    publicWorkUrl: 'https://github.com/example-zofia',
    stackTags: ['Python'],
    price25Cents: 9_000,
    price50Cents: 18_000,
    weekdays: [1, 3, 5, 6],
    hoursUtc: [9, 14, 19],
  },
  {
    slug: 'lucas-moreau',
    displayName: 'Lucas Moreau',
    headline: 'Architect for AI features in TypeScript and Python products',
    bio: 'I help teams add AI features to existing products: where the model call belongs, how to test it, and what to log. I have shipped agents in both Python and TypeScript stacks.',
    yearsOfExperience: 11,
    publicWorkUrl: 'https://github.com/example-lucas',
    stackTags: ['AI agents', 'Python', 'TypeScript'],
    price25Cents: 45_000,
    price50Cents: 85_000,
    weekdays: [3],
    hoursUtc: [8, 10, 14],
  },
  {
    slug: 'priya-raman',
    displayName: 'Priya Raman',
    headline: 'Full-stack TypeScript, React and Next.js performance',
    bio: 'I profile and speed up React and Next.js applications: bundle size, rendering and data fetching. Bring a trace or a slow route and we will find where the time goes.',
    yearsOfExperience: 7,
    publicWorkUrl: 'https://github.com/example-priya',
    stackTags: ['React', 'TypeScript'],
    price25Cents: 18_000,
    price50Cents: 34_000,
    weekdays: [1, 2, 4],
    hoursUtc: [6, 11, 20],
  },
  {
    slug: 'jan-zielinski',
    displayName: 'Jan Zieliński',
    headline: 'CTO, engineering leadership and AI agent platforms',
    bio: 'I run engineering at a company that builds agent infrastructure in TypeScript. Sessions cover technical strategy, hiring and team structure, and architecture reviews.',
    yearsOfExperience: 18,
    publicWorkUrl: 'https://github.com/example-jan',
    stackTags: ['TypeScript', 'AI agents'],
    price25Cents: 60_000,
    price50Cents: 120_000,
    weekdays: [5],
    hoursUtc: [16, 17],
  },
];

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export function catalogEmail(mentor: Pick<CatalogMentor, 'slug'>): string {
  return `${mentor.slug}@${CATALOG_EMAIL_DOMAIN}`;
}

/**
 * The slot instants for one mentor, starting tomorrow (UTC). Starting tomorrow with no hour
 * before 06:00 keeps every instant at least six hours away, comfortably past the two-hour
 * booking lead time whatever the time of seeding.
 */
export function catalogSlotInstants(mentor: CatalogMentor, now: Date): Date[] {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const instants: Date[] = [];
  for (let day = 1; day <= CATALOG_SLOT_DAYS; day += 1) {
    const midnight = today + day * DAY;
    if (!mentor.weekdays.includes(new Date(midnight).getUTCDay())) continue;
    for (const hour of mentor.hoursUtc) instants.push(new Date(midnight + hour * HOUR));
  }
  return instants;
}

/** The offer fields a seeder owns on a mentor profile. */
export interface SeededOffer {
  headline: string;
  bio: string;
  yearsOfExperience: number;
  slug: string;
  publicWorkUrl: string;
  stackTags: CatalogStackTag[];
  price25Cents: number;
  price50Cents: number;
  lastPublishedAvailabilityAt: Date;
}

/**
 * Create or reconcile `user`'s mentor profile as a published offer, then add every instant
 * in `instants` that has no active slot yet. Shared by the catalogue and operator seeders.
 * `publishedAt` is only filled in when absent; slots are only ever added.
 */
export async function upsertPublishedOffer(
  em: EntityManager,
  user: { id: string },
  offer: SeededOffer,
  instants: readonly Date[],
  now: Date,
): Promise<IMentorProfile> {
  const existing = await em.findOne(MentorProfile, { user: user.id });
  let profile: IMentorProfile;
  let taken = new Set<number>();
  if (existing === null) {
    profile = em.create(MentorProfile, { user, ...offer, publishedAt: now } as never);
  } else {
    profile = existing;
    Object.assign(profile, offer);
    profile.publishedAt ??= now;
    const active = await em.find(Slot, {
      mentorProfile: profile.id,
      removedAt: null,
      startsAt: { $gt: now },
    });
    taken = new Set(active.map((slot) => slot.startsAt.getTime()));
  }

  for (const startsAt of instants) {
    if (taken.has(startsAt.getTime())) continue;
    em.create(Slot, { mentorProfile: profile, startsAt, removedAt: null });
  }
  return profile;
}

/**
 * Eight published mentors with different stacks, experience, prices and two weeks of
 * availability, so `/mentors`, its stack filter, mentor pages and booking can be looked at
 * with realistic variety. Each mentor can sign in with `SEED_PASSWORD`.
 *
 * **Never part of `npm run db:seed`.** Run it with `npm run db:seed:mentors`. The default
 * seed's nearly empty catalogue is a state screens and integration tests assert on.
 *
 * **Re-runnable without deleting anything.** Users and profiles are upserted by email, in
 * the same way as `DatabaseSeeder`: identity and offer fields are reconciled, while
 * `publishedAt`, `emailVerifiedAt` and `passwordHash` are only filled in when absent. Slots
 * are only added, and an instant that already has an active slot is skipped. A re-run tops
 * the two-week window up and never duplicates or removes a slot somebody may have booked.
 */
export class MentorCatalogSeeder extends Seeder {
  async run(em: EntityManager): Promise<void> {
    const now = new Date();

    for (const [index, mentor] of CATALOG_MENTORS.entries()) {
      const email = catalogEmail(mentor);
      let user = await em.findOne(User, { email });
      if (user === null) {
        user = em.create(User, {
          email,
          displayName: mentor.displayName,
          roles: ['mentor'],
          githubLogin: null,
          emailVerifiedAt: now,
          passwordHash: SEED_PASSWORD_HASH,
        });
      } else {
        user.displayName = mentor.displayName;
        user.roles = ['mentor'];
        user.emailVerifiedAt ??= now;
        user.passwordHash ??= SEED_PASSWORD_HASH;
      }

      await upsertPublishedOffer(em, user, {
        headline: mentor.headline,
        bio: mentor.bio,
        yearsOfExperience: mentor.yearsOfExperience,
        slug: mentor.slug,
        publicWorkUrl: mentor.publicWorkUrl,
        stackTags: [...mentor.stackTags],
        price25Cents: mentor.price25Cents,
        price50Cents: mentor.price50Cents,
        // Staggered by a minute per mentor, so the catalogue order (newest availability
        // first) is the fixture order rather than whatever the insert timing produced.
        lastPublishedAvailabilityAt: new Date(now.getTime() - index * 60_000),
      }, catalogSlotInstants(mentor, now), now);
    }
  }
}
