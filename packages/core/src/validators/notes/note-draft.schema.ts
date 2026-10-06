import { MAX_NOTE_LENGTH } from '@devmentor/db/note-limits';
import { z } from 'zod';

/**
 * The draft session note's shape at the HTTP boundary (#28).
 *
 * **Trimmed before it is measured**, so " " is an empty note rather than a one-character one,
 * and what the mentee is asked to approve is what the mentor wrote.
 *
 * The bound is `MAX_NOTE_LENGTH`, the same constant the column's `CHECK` is generated from, so
 * the schema can never accept a body Postgres then refuses. It is imported from the
 * `@devmentor/db/note-limits` subpath rather than the package root because the draft form
 * bundles this schema for the browser, and the root pulls in MikroORM and `pg`.
 *
 * Whether the mentor may draft yet (the answer comes first) and whether a version awaits the
 * mentee are **not** here. That is party and state policy and belongs to `SessionNoteService`.
 */
export const noteDraftSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Write the note before saving it.')
    .max(
      MAX_NOTE_LENGTH,
      `Keep the note to ${MAX_NOTE_LENGTH.toLocaleString('en-GB')} characters or fewer.`,
    ),
});

export type NoteDraftInput = z.infer<typeof noteDraftSchema>;
