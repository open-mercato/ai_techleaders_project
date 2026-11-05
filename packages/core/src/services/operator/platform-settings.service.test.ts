import { describe, expect, it, vi } from 'vitest';
import {
  LockMode,
  PlatformSettings as PlatformSettingsRow,
  User,
  type EntityManager,
  type IPlatformSettings,
  type IUser,
} from '@devmentor/db';
import type { Session } from '../../http/auth';
import { ForbiddenError, UnauthorizedError, ValidationError } from '../../http/errors';
import {
  PLATFORM_SETTINGS_UNAVAILABLE_MESSAGE,
  PlatformSettingsService,
} from './platform-settings.service';

const UPDATED_AT = new Date('2026-10-08T09:00:00.000Z');
const OPERATOR: Session = { userId: 'operator-1', roles: ['operator'] };

function row(overrides: Partial<IPlatformSettings> = {}): IPlatformSettings {
  return {
    id: 1,
    minPrice25Cents: 9_000,
    maxPrice25Cents: 60_000,
    minPrice50Cents: 18_000,
    maxPrice50Cents: 120_000,
    feePercent: 20,
    currency: 'PLN',
    updatedBy: null,
    createdAt: UPDATED_AT,
    updatedAt: UPDATED_AT,
    ...overrides,
  } as IPlatformSettings;
}

function harness(
  stored: IPlatformSettings | null | Error = row(),
  session: Session | null = OPERATOR,
  operator: IUser | null = { id: 'operator-1', displayName: 'Founder A' } as IUser,
) {
  const read = vi.fn(async (entity: unknown) => {
    if (entity === User) return operator;
    if (stored instanceof Error) throw stored;
    return stored;
  });
  const tx = { findOne: read, flush: vi.fn().mockResolvedValue(undefined) };
  const em = {
    findOne: read,
    transactional: vi.fn(async (run: (inner: typeof tx) => unknown) => run(tx)),
  };
  const service = new PlatformSettingsService({
    em: em as unknown as EntityManager,
    session: Promise.resolve(session),
  });
  return { service, em, tx, read };
}

const DEFAULTS = {
  currency: 'PLN',
  priceBounds: {
    p25: { minCents: 9_000, maxCents: 60_000 },
    p50: { minCents: 18_000, maxCents: 120_000 },
  },
  feePercent: 20,
};

const UPDATE = { min25: 100, max25: 500, min50: 200, max50: 1_000, feePercent: 15 };

describe('PlatformSettingsService.get', () => {
  it('reads the one row as the policy, and each duration bound', async () => {
    const { service, read } = harness();
    await expect(service.get()).resolves.toEqual(DEFAULTS);
    await expect(service.boundsFor('25')).resolves.toEqual({ minCents: 9_000, maxCents: 60_000 });
    await expect(service.boundsFor('50')).resolves.toEqual({ minCents: 18_000, maxCents: 120_000 });
    expect(read).toHaveBeenCalledWith(PlatformSettingsRow, { id: 1 }, { populate: ['updatedBy'] });
  });

  it('reads the row once per request scope', async () => {
    const { service, read } = harness();
    await service.get();
    await service.splitFor(9_000);
    await service.boundsFor('25');
    expect(read).toHaveBeenCalledOnce();
  });

  it.each([
    ['a missing row', null],
    ['an unreadable database', new Error('connection refused')],
    ['a row a CHECK should have refused', row({ minPrice25Cents: 70_000 })],
  ])('fails closed with the 503 consumers already handle for %s', async (_case, stored) => {
    const { service } = harness(stored);
    await expect(service.get()).rejects.toMatchObject({
      status: 503,
      code: 'service_unavailable',
      message: PLATFORM_SETTINGS_UNAVAILABLE_MESSAGE,
    });
  });

  it('does not memoise a failed read, so the next call tries again', async () => {
    const { service, read } = harness();
    read.mockRejectedValueOnce(new Error('blip'));
    await expect(service.get()).rejects.toMatchObject({ status: 503 });
    await expect(service.get()).resolves.toEqual(DEFAULTS);
    expect(read).toHaveBeenCalledTimes(2);
  });
});

describe('PlatformSettingsService.splitFor', () => {
  const withFee = (feePercent: number) => harness(row({ feePercent })).service;

  it('keeps 20% and leaves the rest to the mentor (D11)', async () => {
    await expect(withFee(20).splitFor(9_000)).resolves.toEqual({
      platformFeeCents: 1_800,
      mentorShareCents: 7_200,
    });
  });

  it.each([999, 1, 7, 12_345, 100_000])(
    'always sums back to the price, whatever the rounding did (%i)',
    async (priceCents) => {
      const split = await withFee(20).splitFor(priceCents);
      // The share is the remainder, never a second percentage.
      expect(split.platformFeeCents + split.mentorShareCents).toBe(priceCents);
    },
  );

  it('rounds the fee to the nearest cent', async () => {
    // 20% of 999 is 199.8.
    expect((await withFee(20).splitFor(999)).platformFeeCents).toBe(200);
  });

  it.each([0, 100])('honours a fee of %i percent at the ends of the range', async (feePercent) => {
    const split = await withFee(feePercent).splitFor(10_000);
    expect(split.platformFeeCents).toBe(feePercent === 0 ? 0 : 10_000);
    expect(split.mentorShareCents).toBe(feePercent === 0 ? 10_000 : 0);
  });

  it('refuses a fee outside the range rather than splitting by it', async () => {
    await expect(withFee(120).splitFor(10_000)).rejects.toThrow(
      PLATFORM_SETTINGS_UNAVAILABLE_MESSAGE,
    );
  });
});

describe('PlatformSettingsService.details', () => {
  it('requires a signed-in operator', async () => {
    await expect(harness(row(), null).service.details()).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(
      harness(row(), { userId: 'm', roles: ['mentor'] }).service.details(),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('returns the policy with when and by whom it was last changed', async () => {
    await expect(harness().service.details()).resolves.toEqual({
      ...DEFAULTS,
      updatedAt: UPDATED_AT.toISOString(),
      updatedBy: null,
    });
    await expect(
      harness(row({ updatedBy: { displayName: 'Founder B' } as IUser })).service.details(),
    ).resolves.toMatchObject({ updatedBy: 'Founder B' });
  });
});

describe('PlatformSettingsService.update', () => {
  it('requires a signed-in operator before touching anything', async () => {
    const anonymous = harness(row(), null);
    await expect(anonymous.service.update(UPDATE)).rejects.toBeInstanceOf(UnauthorizedError);
    const mentor = harness(row(), { userId: 'm', roles: ['mentor'] });
    await expect(mentor.service.update(UPDATE)).rejects.toBeInstanceOf(ForbiddenError);
    expect(anonymous.em.transactional).not.toHaveBeenCalled();
    expect(mentor.em.transactional).not.toHaveBeenCalled();
  });

  it('stores whole PLN as cents under a row lock, records the operator, and returns the details', async () => {
    const stored = row();
    const { service, tx, read } = harness(stored);

    await expect(service.update(UPDATE)).resolves.toEqual({
      currency: 'PLN',
      priceBounds: {
        p25: { minCents: 10_000, maxCents: 50_000 },
        p50: { minCents: 20_000, maxCents: 100_000 },
      },
      feePercent: 15,
      updatedAt: UPDATED_AT.toISOString(),
      updatedBy: 'Founder A',
    });
    expect(read).toHaveBeenCalledWith(
      PlatformSettingsRow,
      { id: 1 },
      { populate: ['updatedBy'], lockMode: LockMode.PESSIMISTIC_WRITE },
    );
    expect(read).toHaveBeenCalledWith(User, { id: 'operator-1' });
    expect(stored).toMatchObject({
      minPrice25Cents: 10_000,
      maxPrice25Cents: 50_000,
      minPrice50Cents: 20_000,
      maxPrice50Cents: 100_000,
      feePercent: 15,
    });
    expect(tx.flush).toHaveBeenCalledOnce();
  });

  it('writes through the memo, so a read-back in the same scope sees the new policy', async () => {
    const { service, read } = harness();
    await expect(service.get()).resolves.toMatchObject({ feePercent: 20 });
    await service.update(UPDATE);
    read.mockClear();
    await expect(service.get()).resolves.toMatchObject({ feePercent: 15 });
    expect(read).not.toHaveBeenCalled();
  });

  it('refuses an inverted bound or a fee outside 0-100 with field errors, writing nothing', async () => {
    const { service, em } = harness();
    const error = await service
      .update({ ...UPDATE, min25: 600, feePercent: 101 })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).fieldErrors).toMatchObject({
      min25: ['The 25-minute minimum cannot be above its maximum.'],
      feePercent: ['The fee cannot be above 100%.'],
    });
    expect(em.transactional).not.toHaveBeenCalled();
  });

  it('refuses an operator whose account vanished mid-request', async () => {
    const { service, tx } = harness(row(), OPERATOR, null);
    await expect(service.update(UPDATE)).rejects.toBeInstanceOf(UnauthorizedError);
    expect(tx.flush).not.toHaveBeenCalled();
  });
});

describe('PlatformSettingsService session handling', () => {
  it('never leaves a rejected session promise unhandled, and still serves get()', async () => {
    const failure = new Error('session lookup failed');
    const service = new PlatformSettingsService({
      em: { findOne: vi.fn().mockResolvedValue(row()) } as unknown as EntityManager,
      session: Promise.reject(failure),
    });
    await expect(service.get()).resolves.toEqual(DEFAULTS);
    await expect(service.details()).rejects.toBe(failure);
  });
});
