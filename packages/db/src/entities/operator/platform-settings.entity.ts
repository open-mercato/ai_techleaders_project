import { defineEntity, type InferEntity } from '@mikro-orm/core';
import { baseProperties } from '../base.entity';
import { defineSingletonEntity } from '../define';
import { User } from '../auth/user.entity';

const p = defineEntity.properties;

/** The one row's fixed key. The table holds exactly this row (CHECK), created by the migration. */
export const PLATFORM_SETTINGS_ID = 1;

/**
 * The platform's price policy (E05-S02, D09/R08, D11/R10): the four price bounds and the fee,
 * as one operator-edited row.
 *
 * **A single row with a fixed key**, not a key/value table: the five numbers are validated
 * together (each `min <= max`), so they live together. The migration inserts the row from
 * the compiled-in defaults; nothing ever inserts or deletes another, and the `id = 1` CHECK
 * refuses a second row outright.
 *
 * `currency` is stored for honesty, not editable: the money layer is PLN-only. `updatedBy`
 * restricts, so the operator who last changed the policy stays attributable; it is null only
 * for the seeded row.
 */
export const PlatformSettings = defineSingletonEntity('PlatformSettings', () =>
  defineEntity({
    name: 'PlatformSettings',
    tableName: 'platform_settings',
    properties: {
      ...baseProperties,
      id: p.integer().primary().autoincrement(false),
      minPrice25Cents: p.integer().fieldName('min_price_25_cents'),
      maxPrice25Cents: p.integer().fieldName('max_price_25_cents'),
      minPrice50Cents: p.integer().fieldName('min_price_50_cents'),
      maxPrice50Cents: p.integer().fieldName('max_price_50_cents'),
      feePercent: p.integer(),
      currency: p.enum(['PLN'] as const),
      updatedBy: () => p.manyToOne(User).nullable().deleteRule('restrict'),
    },
    checks: [
      { name: 'platform_settings_single_row', expression: '"id" = 1' },
      {
        name: 'platform_settings_bounds_25',
        expression: '"min_price_25_cents" > 0 and "min_price_25_cents" <= "max_price_25_cents"',
      },
      {
        name: 'platform_settings_bounds_50',
        expression: '"min_price_50_cents" > 0 and "min_price_50_cents" <= "max_price_50_cents"',
      },
      {
        name: 'platform_settings_fee_percent',
        expression: '"fee_percent" >= 0 and "fee_percent" <= 100',
      },
    ],
  }),
);

export type IPlatformSettings = InferEntity<typeof PlatformSettings>;
