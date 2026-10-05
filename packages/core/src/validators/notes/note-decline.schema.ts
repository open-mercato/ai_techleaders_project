import { MAX_DECLINE_COMMENT_LENGTH } from '@devmentor/db/note-limits';
import { z } from 'zod';

/**
 * A decline's shape at the HTTP boundary (#29, R12): the mentee refuses the exact text they
 * were shown and **must say why**. The comment is the one validation this feature cannot
 * soften, so it arrives as `fieldErrors.comment` on the control that needs it.
 *
 * Trimmed before it is measured, so " " is no comment at all. The bound comes from the
 * import-free `@devmentor/db/note-limits` subpath because the decline form bundles this schema
 * for the browser, and the package root pulls in MikroORM and `pg`.
 *
 * Whether the caller is the mentee and whether a version awaits a decision are state and party
 * policy, which belong to `SessionNoteService`.
 */
export const noteDeclineSchema = z.object({
  comment: z
    .string()
    .trim()
    .min(1, 'Say what you would like changed, so your mentor can redraft.')
    .max(
      MAX_DECLINE_COMMENT_LENGTH,
      `Keep the comment to ${MAX_DECLINE_COMMENT_LENGTH.toLocaleString('en-GB')} characters or fewer.`,
    ),
});

export type NoteDeclineInput = z.infer<typeof noteDeclineSchema>;
