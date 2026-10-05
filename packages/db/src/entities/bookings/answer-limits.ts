/**
 * The longest written answer a mentor may post.
 *
 * Lives here, in the leaf package, next to the column it bounds, exactly like
 * `MAX_MESSAGE_LENGTH`: the database `CHECK` is the last line of defence and the validator at
 * the HTTP boundary must agree with it, so a body the schema accepts can never come back from
 * Postgres as a 500.
 *
 * **In a file of its own, with no imports, so the browser can reach it.** The answer form
 * validates with the same Zod schema the route uses, and that schema needs this bound; the
 * package root and `booking.entity.ts` pull in MikroORM and `pg`, which cannot be bundled for
 * a client component. `@devmentor/db/answer-limits` is the subpath that exists for this one
 * constant, and `booking.entity.ts` re-exports it so the column and its bound stay together.
 */
export const MAX_ANSWER_LENGTH = 20000;
