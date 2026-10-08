import { z } from 'zod';
import { MAX_DISPUTE_TEXT_LENGTH } from './dispute-create.schema';

/**
 * The operator's outcome (E05-S03, D10/R09). `manual_refund` records a refund done by hand in
 * the Stripe dashboard — the product never issues one. The literals repeat `DISPUTE_OUTCOMES`
 * from `@devmentor/db` on purpose: this schema is bundled into the browser and must not import
 * the db root (`.ai/lessons.md`); a unit test pins the two lists together.
 */
export const DISPUTE_OUTCOME_VALUES = ['no_refund', 'manual_refund'] as const;

export const disputeResolveSchema = z.object({
  outcome: z.enum(DISPUTE_OUTCOME_VALUES, { error: 'Choose an outcome.' }),
  outcomeNote: z
    .string()
    .trim()
    .min(1, 'Write the note both parties will read.')
    .max(MAX_DISPUTE_TEXT_LENGTH, `Keep it under ${MAX_DISPUTE_TEXT_LENGTH} characters.`),
});

export type DisputeResolveInput = z.infer<typeof disputeResolveSchema>;
