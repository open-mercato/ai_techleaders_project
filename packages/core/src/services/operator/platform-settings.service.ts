import { z } from 'zod';
import {
  LockMode,
  PLATFORM_SETTINGS_ID,
  PlatformSettings as PlatformSettingsRow,
  User,
  type EntityManager,
  type IPlatformSettings,
} from '@devmentor/db';
import type { Cents, PriceBounds } from '../../money/money';
import type { SessionLength } from '../../domain/vocabularies/session-lengths';
import { requireRole, type Session } from '../../http/auth';
import { ServiceUnavailableError, UnauthorizedError, ValidationError } from '../../http/errors';
import {
  platformSettingsUpdateSchema,
  type PlatformSettingsUpdateInput,
} from '../../validators/operator/platform-settings-update.schema';

const POSTGRES_INTEGER_MAX = 2_147_483_647;
const rangeSchema = z.object({
  minCents: z.number().int().positive().max(POSTGRES_INTEGER_MAX),
  maxCents: z.number().int().positive().max(POSTGRES_INTEGER_MAX),
}).strict().refine((range) => range.minCents <= range.maxCents);
const settingsSchema = z.object({
  currency: z.literal('PLN'),
  priceBounds: z.object({ p25: rangeSchema, p50: rangeSchema }).strict(),
  feePercent: z.number().int().min(0).max(100),
}).strict();

export interface PlatformSettings {
  currency: 'PLN';
  priceBounds: { p25: PriceBounds; p50: PriceBounds };
  /** DevMentor's share of a paid session, in whole percent (D11, R10). */
  feePercent: number;
}

/** The policy plus who changed it last — what `/admin/settings` shows. */
export interface PlatformSettingsDetails extends PlatformSettings {
  updatedAt: string;
  /** Display name of the operator who saved last; `null` for the seeded row. */
  updatedBy: string | null;
}

/** What DevMentor keeps and what the mentor is owed, from one price. */
export interface FeeSplit {
  platformFeeCents: Cents;
  mentorShareCents: Cents;
}

export const PLATFORM_SETTINGS_UNAVAILABLE_MESSAGE =
  'Platform pricing is temporarily unavailable. Please try again.';

const CENTS_PER_PLN = 100;

/** Read the row as the policy, failing closed (503) on anything a CHECK should have refused. */
function toSettings(row: IPlatformSettings): PlatformSettings {
  const parsed = settingsSchema.safeParse({
    currency: row.currency,
    priceBounds: {
      p25: { minCents: row.minPrice25Cents, maxCents: row.maxPrice25Cents },
      p50: { minCents: row.minPrice50Cents, maxCents: row.maxPrice50Cents },
    },
    feePercent: row.feePercent,
  });
  if (!parsed.success) {
    throw new ServiceUnavailableError(PLATFORM_SETTINGS_UNAVAILABLE_MESSAGE);
  }
  return parsed.data;
}

function toDetails(row: IPlatformSettings): PlatformSettingsDetails {
  return {
    ...toSettings(row),
    updatedAt: row.updatedAt.toISOString(),
    updatedBy: row.updatedBy?.displayName ?? null,
  };
}

function fieldErrorsOf(error: z.ZodError): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) (fieldErrors[issue.path.join('.')] ??= []).push(issue.message);
  return fieldErrors;
}

/**
 * The platform's price policy (E05-S02): the four bounds and the fee, read from the one
 * `platform_settings` row and edited by the operator.
 *
 * This is the boundary the env-backed version promised: consumers keep the same name and the
 * same `PlatformSettings` / `FeeSplit` shapes, and only learned to `await`. The row is read
 * **once per request scope** (the service is scoped and memoises the read); `update` writes
 * through the memo, so a read-back in the same scope sees the new values. A missing or
 * unreadable row is the same `503` consumers already handle, so a page still renders — and
 * the app still builds and boots — with no database.
 *
 * Fee changes reach later bookings only: E03-S06 snapshots the split at confirmation.
 */
export class PlatformSettingsService {
  private readonly em: EntityManager;
  private readonly session: Promise<Session | null>;
  private cached: Promise<PlatformSettings> | undefined;

  constructor({ em, session }: { em: EntityManager; session: Promise<Session | null> }) {
    this.em = em;
    this.session = session;
    void session.catch(() => undefined);
  }

  private async row(em: EntityManager, lock = false): Promise<IPlatformSettings> {
    let row: IPlatformSettings | null;
    try {
      row = await em.findOne(
        PlatformSettingsRow,
        { id: PLATFORM_SETTINGS_ID },
        { populate: ['updatedBy'], ...(lock ? { lockMode: LockMode.PESSIMISTIC_WRITE } : {}) },
      );
    } catch {
      throw new ServiceUnavailableError(PLATFORM_SETTINGS_UNAVAILABLE_MESSAGE);
    }
    if (row === null) {
      throw new ServiceUnavailableError(PLATFORM_SETTINGS_UNAVAILABLE_MESSAGE);
    }
    return row;
  }

  private async operatorSession(): Promise<Session> {
    const session = await this.session;
    if (session === null) throw new UnauthorizedError();
    requireRole(session, 'operator');
    return session;
  }

  /** The policy in force, read once per request scope. A failed read is not memoised. */
  get(): Promise<PlatformSettings> {
    this.cached ??= this.row(this.em)
      .then(toSettings)
      .catch((error: unknown) => {
        this.cached = undefined;
        throw error;
      });
    return this.cached;
  }

  async boundsFor(length: SessionLength): Promise<PriceBounds> {
    const { priceBounds } = await this.get();
    return length === '25' ? priceBounds.p25 : priceBounds.p50;
  }

  /**
   * Split a price into DevMentor's fee and the mentor's share (D11, R10).
   *
   * **The share is the remainder, never a second percentage.** Rounding two percentages
   * independently leaves or invents a cent: 20% of 999 is 199.8, and `round(199.8)` plus
   * `round(799.2)` is 200 + 799 = 999 only by luck. Taking the fee and subtracting it makes
   * the two always sum back to the price, whatever the rounding did.
   */
  async splitFor(priceCents: Cents): Promise<FeeSplit> {
    const platformFeeCents = Math.round((priceCents * (await this.get()).feePercent) / 100);
    return { platformFeeCents, mentorShareCents: priceCents - platformFeeCents };
  }

  /** The policy with its last change, for the operator's screen. Operator-only. */
  async details(): Promise<PlatformSettingsDetails> {
    await this.operatorSession();
    return toDetails(await this.row(this.em));
  }

  /**
   * Replace the policy (operator-only). Validated here as well as at the route, so no caller
   * can store an inverted bound or a fee outside 0–100 — the row's CHECKs are the last word.
   * Existing mentor prices are **not** touched: R08 holds a mentor to the bounds on their next
   * save, which `MentorProfileService.updatePrices` already enforces. Two operators saving at
   * once: the row lock serialises them and the last write wins, visibly, through `updatedBy`.
   */
  async update(input: PlatformSettingsUpdateInput): Promise<PlatformSettingsDetails> {
    const session = await this.operatorSession();
    const parsed = platformSettingsUpdateSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError('Validation failed', fieldErrorsOf(parsed.error));
    }
    const value = parsed.data;
    const row = await this.em.transactional(async (tx) => {
      const locked = await this.row(tx, true);
      const operator = await tx.findOne(User, { id: session.userId });
      if (operator === null) throw new UnauthorizedError();
      locked.minPrice25Cents = value.min25 * CENTS_PER_PLN;
      locked.maxPrice25Cents = value.max25 * CENTS_PER_PLN;
      locked.minPrice50Cents = value.min50 * CENTS_PER_PLN;
      locked.maxPrice50Cents = value.max50 * CENTS_PER_PLN;
      locked.feePercent = value.feePercent;
      locked.updatedBy = operator;
      await tx.flush();
      return locked;
    });
    const details = toDetails(row);
    this.cached = Promise.resolve(toSettings(row));
    return details;
  }
}
