import { z } from 'zod';

/**
 * The operator's price-policy body (E05-S02, D09/R08, D11/R10). Parsed by
 * `PUT /api/operator/settings`, again inside `PlatformSettingsService.update`, and in the
 * browser by the `/admin/settings` form — so it imports nothing but zod.
 *
 * Bounds are **whole PLN amounts** (stored as cents): what an operator types, and what the
 * compiled-in defaults already are. The ceiling keeps `amount * 100` inside a PostgreSQL
 * `int`. The fee is a whole percent from 0 to 100.
 */
const PLN_MAX = 21_474_836;

function plnAmount() {
  return z.coerce
    .number({ error: 'Enter a whole PLN amount.' })
    .int('Use a whole PLN amount, with no decimals.')
    .positive('Enter an amount above PLN 0.')
    .max(PLN_MAX, `Enter at most PLN ${PLN_MAX}.`);
}

export const platformSettingsUpdateSchema = z
  .object({
    min25: plnAmount(),
    max25: plnAmount(),
    min50: plnAmount(),
    max50: plnAmount(),
    feePercent: z.coerce
      .number({ error: 'Enter the fee as a whole percent.' })
      .int('Use a whole percent, with no decimals.')
      .min(0, 'The fee cannot be below 0%.')
      .max(100, 'The fee cannot be above 100%.'),
  })
  .superRefine((value, ctx) => {
    for (const length of ['25', '50'] as const) {
      if (value[`min${length}`] > value[`max${length}`]) {
        ctx.addIssue({
          code: 'custom',
          path: [`min${length}`],
          message: `The ${length}-minute minimum cannot be above its maximum.`,
        });
      }
    }
  });

export type PlatformSettingsUpdateInput = z.infer<typeof platformSettingsUpdateSchema>;
