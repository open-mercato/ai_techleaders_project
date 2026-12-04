import type { EntityManager } from '@mikro-orm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MentorProfile } from '../entities/mentors/mentor-profile.entity';
import { Slot } from '../entities/availability/slot.entity';
import { User } from '../entities/auth/user.entity';
import {
  CATALOG_MENTORS,
  CATALOG_SLOT_DAYS,
  MentorCatalogSeeder,
  catalogEmail,
  catalogSlotInstants,
} from './mentor-catalog.seeder';
import { SEED_PASSWORD_HASH } from './seed-password';

// A Saturday, late in the UTC day: the worst case for the lead time.
const NOW = new Date('2026-11-07T23:30:00.000Z');
const BOUNDS = { 25: { min: 9_000, max: 60_000 }, 50: { min: 18_000, max: 120_000 } };
const STACK_TAGS = ['TypeScript', 'React', 'Python', 'AI agents'];

interface Created {
  entity: unknown;
  data: Record<string, unknown>;
}

function makeEm({
  users = new Map<string, Record<string, unknown>>(),
  profiles = new Map<string, Record<string, unknown>>(),
  activeSlots = [] as { startsAt: Date }[],
} = {}) {
  const created: Created[] = [];
  const slotQueries: Record<string, unknown>[] = [];
  const em = {
    findOne: vi.fn(async (entity: unknown, where: Record<string, unknown>) => {
      if (entity === User) return users.get(where.email as string) ?? null;
      if (entity === MentorProfile) return profiles.get(where.user as string) ?? null;
      throw new Error('unexpected findOne');
    }),
    find: vi.fn(async (entity: unknown, where: Record<string, unknown>) => {
      expect(entity).toBe(Slot);
      slotQueries.push(where);
      return activeSlots;
    }),
    create: vi.fn((entity: unknown, data: Record<string, unknown>) => {
      created.push({ entity, data });
      return { id: `created-${created.length}`, ...data };
    }),
  };
  return { em: em as unknown as EntityManager, created, slotQueries };
}

const createdOf = (created: Created[], entity: unknown) =>
  created.filter((item) => item.entity === entity).map((item) => item.data);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe('CATALOG_MENTORS', () => {
  it('is varied and valid: unique slugs, known tags, prices inside the default bounds', () => {
    expect(CATALOG_MENTORS).toHaveLength(8);
    expect(new Set(CATALOG_MENTORS.map((m) => m.slug)).size).toBe(CATALOG_MENTORS.length);
    for (const mentor of CATALOG_MENTORS) {
      expect(mentor.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(mentor.stackTags.length).toBeGreaterThan(0);
      expect(mentor.stackTags.every((tag) => STACK_TAGS.includes(tag))).toBe(true);
      expect(mentor.price25Cents).toBeGreaterThanOrEqual(BOUNDS[25].min);
      expect(mentor.price25Cents).toBeLessThanOrEqual(BOUNDS[25].max);
      expect(mentor.price50Cents).toBeGreaterThanOrEqual(BOUNDS[50].min);
      expect(mentor.price50Cents).toBeLessThanOrEqual(BOUNDS[50].max);
      expect(Math.min(...mentor.hoursUtc)).toBeGreaterThanOrEqual(6);
    }
    // Every stack-tag filter on /mentors has at least one seeded mentor to show.
    for (const tag of STACK_TAGS) {
      expect(CATALOG_MENTORS.some((m) => (m.stackTags as string[]).includes(tag))).toBe(true);
    }
  });
});

describe('catalogSlotInstants', () => {
  it('covers the next 14 UTC days from tomorrow on the fixture weekdays and hours', () => {
    const mentor = { ...CATALOG_MENTORS[0]!, weekdays: [0, 1, 2, 3, 4, 5, 6], hoursUtc: [6] };

    const instants = catalogSlotInstants(mentor, NOW);

    expect(instants).toHaveLength(CATALOG_SLOT_DAYS);
    expect(instants[0]!.toISOString()).toBe('2026-11-08T06:00:00.000Z');
    expect(instants.at(-1)!.toISOString()).toBe('2026-11-21T06:00:00.000Z');
  });

  it('skips weekdays the mentor is not available on', () => {
    const mentor = { ...CATALOG_MENTORS[0]!, weekdays: [1], hoursUtc: [8, 9] };

    const instants = catalogSlotInstants(mentor, NOW);

    expect(instants.map((at) => at.toISOString())).toEqual([
      '2026-11-09T08:00:00.000Z',
      '2026-11-09T09:00:00.000Z',
      '2026-11-16T08:00:00.000Z',
      '2026-11-16T09:00:00.000Z',
    ]);
  });

  it('keeps every seeded instant past the two-hour booking lead time', () => {
    for (const mentor of CATALOG_MENTORS) {
      const instants = catalogSlotInstants(mentor, NOW);
      expect(instants.length).toBeGreaterThan(0);
      for (const at of instants) expect(at.getTime() - NOW.getTime()).toBeGreaterThan(2 * 3_600_000);
    }
  });
});

describe('MentorCatalogSeeder', () => {
  it('creates a verified, password-enabled mentor with a published offer and slots on a first run', async () => {
    const harness = makeEm();

    await new MentorCatalogSeeder().run(harness.em);

    const users = createdOf(harness.created, User);
    expect(users.map((u) => u.email)).toEqual(CATALOG_MENTORS.map(catalogEmail));
    expect(users[0]).toMatchObject({
      email: 'maja-kowalska@catalog.devmentor.test',
      displayName: 'Maja Kowalska',
      roles: ['mentor'],
      githubLogin: null,
      emailVerifiedAt: NOW,
      passwordHash: SEED_PASSWORD_HASH,
    });

    const profiles = createdOf(harness.created, MentorProfile);
    expect(profiles).toHaveLength(CATALOG_MENTORS.length);
    expect(profiles[0]).toMatchObject({
      slug: 'maja-kowalska',
      stackTags: ['TypeScript', 'React'],
      price25Cents: 15_000,
      price50Cents: 28_000,
      publishedAt: NOW,
      lastPublishedAvailabilityAt: NOW,
    });
    expect((profiles[1]!.lastPublishedAvailabilityAt as Date).getTime()).toBe(NOW.getTime() - 60_000);

    const expectedSlots = CATALOG_MENTORS.reduce(
      (sum, mentor) => sum + catalogSlotInstants(mentor, NOW).length,
      0,
    );
    const slots = createdOf(harness.created, Slot);
    expect(slots).toHaveLength(expectedSlots);
    expect(slots.every((slot) => slot.removedAt === null)).toBe(true);
    // A brand-new profile has no slots to look up.
    expect(harness.slotQueries).toHaveLength(0);
  });

  it('reconciles an existing mentor without overwriting what the product owns', async () => {
    const mentor = CATALOG_MENTORS[0]!;
    const verifiedAt = new Date('2026-01-01T00:00:00.000Z');
    const publishedAt = new Date('2026-02-01T00:00:00.000Z');
    const user: Record<string, unknown> = {
      id: 'user-1',
      displayName: 'Old name',
      roles: ['mentee'],
      emailVerifiedAt: verifiedAt,
      passwordHash: 'changed-by-the-mentor',
    };
    const profile: Record<string, unknown> = {
      id: 'profile-1',
      headline: 'Old headline',
      price25Cents: 1,
      publishedAt,
    };
    const [first, second] = catalogSlotInstants(mentor, NOW);
    const harness = makeEm({
      users: new Map([[catalogEmail(mentor), user]]),
      profiles: new Map([['user-1', profile]]),
      activeSlots: [{ startsAt: first! }, { startsAt: second! }],
    });

    await new MentorCatalogSeeder().run(harness.em);

    expect(user).toMatchObject({
      displayName: mentor.displayName,
      roles: ['mentor'],
      emailVerifiedAt: verifiedAt,
      passwordHash: 'changed-by-the-mentor',
    });
    expect(profile).toMatchObject({
      headline: mentor.headline,
      price25Cents: mentor.price25Cents,
      publishedAt,
    });
    expect(harness.slotQueries[0]).toMatchObject({
      mentorProfile: 'profile-1',
      removedAt: null,
      startsAt: { $gt: NOW },
    });
    // Existing instants are skipped, the rest of the window is topped up on the same profile.
    const mine = createdOf(harness.created, Slot).filter((slot) => slot.mentorProfile === profile);
    expect(mine).toHaveLength(catalogSlotInstants(mentor, NOW).length - 2);
    expect(mine.map((slot) => (slot.startsAt as Date).getTime())).not.toContain(first!.getTime());
  });

  it('fills in a missing verification, password and publication on an existing mentor', async () => {
    const mentor = CATALOG_MENTORS[0]!;
    const user: Record<string, unknown> = { id: 'user-1', emailVerifiedAt: null, passwordHash: null };
    const profile: Record<string, unknown> = { id: 'profile-1', publishedAt: null };
    const harness = makeEm({
      users: new Map([[catalogEmail(mentor), user]]),
      profiles: new Map([['user-1', profile]]),
    });

    await new MentorCatalogSeeder().run(harness.em);

    expect(user.emailVerifiedAt).toEqual(NOW);
    expect(user.passwordHash).toBe(SEED_PASSWORD_HASH);
    expect(profile.publishedAt).toEqual(NOW);
  });
});
