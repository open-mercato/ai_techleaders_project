/**
 * The states one version of a session note can hold. `db` is the leaf package, so this is the
 * single source of truth for the union: the entity's `status` column is built from it (which is
 * what makes MikroORM generate the membership `CHECK`), and `core` re-exports it so nothing
 * else redeclares the list. Same arrangement as `BOOKING_STATUSES`.
 *
 * - `draft` — the mentor is working. Invisible to the mentee (R12).
 * - `awaiting_approval` — sent; read-only for both until the mentee decides.
 * - `approved` — the mentee approved this exact text. Terminal.
 * - `declined` — the mentee refused it with a comment. Terminal for this version; the
 *   mentor's redraft is a new version.
 *
 * `LIVE_NOTE_STATUSES` is the pair that may exist at most once per session, and it is
 * load-bearing: the partial unique index on `booking` covers exactly these two.
 */
export const NOTE_STATUSES = ['draft', 'awaiting_approval', 'approved', 'declined'] as const;

export type NoteStatus = (typeof NOTE_STATUSES)[number];

export const LIVE_NOTE_STATUSES = ['draft', 'awaiting_approval'] as const;

export type LiveNoteStatus = (typeof LIVE_NOTE_STATUSES)[number];
