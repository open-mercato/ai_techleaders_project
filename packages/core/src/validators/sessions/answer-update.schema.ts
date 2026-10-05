import { MAX_ANSWER_LENGTH } from '@devmentor/db';
import { z } from 'zod';

/**
 * The written answer's shape at the HTTP boundary (#27).
 *
 * **Trimmed before it is measured**, so " " is an empty answer rather than a one-character
 * one, and what is stored is what the mentee reads.
 *
 * The bound is `MAX_ANSWER_LENGTH` from `@devmentor/db`, the same constant the column's
 * `CHECK` is generated from, so the schema can never accept a body Postgres then refuses.
 *
 * Whether the mentor may post yet is **not** here. That is party and clock policy and belongs
 * to `TextSessionService`.
 */
export const answerUpdateSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Write the answer before posting it.')
    .max(
      MAX_ANSWER_LENGTH,
      `Keep the answer to ${MAX_ANSWER_LENGTH.toLocaleString('en-GB')} characters or fewer.`,
    ),
});

export type AnswerUpdateInput = z.infer<typeof answerUpdateSchema>;
