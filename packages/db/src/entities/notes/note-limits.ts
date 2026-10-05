/**
 * The longest session note a mentor may draft.
 *
 * Lives here, in the leaf package, next to the column it bounds, exactly like
 * `MAX_ANSWER_LENGTH`: the database `CHECK` is the last line of defence and the validator at
 * the HTTP boundary must agree with it, so a body the schema accepts can never come back from
 * Postgres as a 500.
 *
 * **In a file of its own, with no imports, so the browser can reach it.** The draft form
 * validates with the same Zod schema the route uses, and that schema needs this bound; the
 * package root and `session-note.entity.ts` pull in MikroORM and `pg`, which cannot be bundled
 * for a client component. `@devmentor/db/note-limits` is the subpath that exists for this one
 * constant, and `session-note.entity.ts` re-exports it so the column and its bound stay
 * together.
 */
export const MAX_NOTE_LENGTH = 20000;

/**
 * The longest comment a mentee may attach to a declined note (R12). Same arrangement as
 * `MAX_NOTE_LENGTH`: import-free, so the decline form can bundle the schema that needs it.
 */
export const MAX_DECLINE_COMMENT_LENGTH = 2000;
