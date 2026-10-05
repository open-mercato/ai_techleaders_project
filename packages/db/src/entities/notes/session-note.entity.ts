import { defineEntity, type InferEntity } from '@mikro-orm/core';
import { baseProperties } from '../base.entity';
import { defineSingletonEntity } from '../define';
import { Booking } from '../bookings/booking.entity';
import { MAX_DECLINE_COMMENT_LENGTH, MAX_NOTE_LENGTH } from './note-limits';
import { LIVE_NOTE_STATUSES, NOTE_STATUSES } from './session-note-status';

const p = defineEntity.properties;

export { MAX_DECLINE_COMMENT_LENGTH, MAX_NOTE_LENGTH };

/**
 * One version of the private note a mentor drafts about a session (R12, D20).
 *
 * **The note is its own table, with versions and a status**, because it has a history a column
 * cannot keep: a decline carries a comment, and the mentor's redraft is a *new row* rather than
 * an edit of the refused one, so "which text did I approve?" stays answerable and D20's decline
 * count is the number of refused versions.
 *
 * **`booking` restricts, unlike `session_messages`.** A transcript is *about* a booking and
 * goes with it; the note is the mentor's asset, and destroying it as a side effect of a row
 * delete is the outcome D20 would least forgive. It hangs off the booking rather than a party,
 * which is what makes "both keep it" one row instead of two copies that can diverge.
 *
 * **The database arbitrates the invariants**, following `bookings_active_slot_unique` rather
 * than a read-then-write: `(booking, version)` is unique; at most one live (`draft` or
 * `awaiting_approval`) version exists per session; at most one `approved` version, for ever.
 * Two concurrent redrafts therefore produce one row and one `23505`. The unique
 * `(booking, version)` index is also the only read this table has (this booking's versions,
 * newest first), so no second index is declared over the same columns.
 *
 * There is deliberately no list route over this table: the privacy guarantee depends on a note
 * being reachable only through its booking's party check.
 */
export const SessionNote = defineSingletonEntity('SessionNote', () =>
  defineEntity({
    name: 'SessionNote',
    tableName: 'session_notes',
    properties: {
      ...baseProperties,
      // Per-property thunk so the cross-entity reference resolves lazily at discovery time.
      booking: () => p.manyToOne(Booking).deleteRule('restrict'),
      version: p.integer(),
      body: p.text(),
      status: p.enum(NOTE_STATUSES).default('draft'),
      /** The mentee's mandatory reason, non-null exactly when the version is `declined`. */
      declineComment: p.text().nullable(),
      /** Stamped when the mentor sends the version. Null only while it is a `draft`. */
      sentAt: p.datetime().nullable(),
      /** Stamped when the mentee approves or declines. Null before that. */
      decidedAt: p.datetime().nullable(),
    },
    uniques: [
      { name: 'session_notes_booking_version_unique', properties: ['booking', 'version'] },
      {
        name: 'session_notes_live_booking_unique',
        properties: ['booking'],
        where: { status: { $in: [...LIVE_NOTE_STATUSES] } },
      },
      {
        name: 'session_notes_approved_booking_unique',
        properties: ['booking'],
        where: { status: 'approved' },
      },
    ],
    checks: [
      {
        // **Two comparisons, not `between`** — PostgreSQL rewrites `between` and MikroORM then
        // reports permanent schema drift; see `session_messages_body_length`.
        name: 'session_notes_body_length',
        expression: `length("body") >= 1 and length("body") <= ${MAX_NOTE_LENGTH}`,
      },
      {
        name: 'session_notes_decline_comment',
        expression: `("status" = 'declined') = ("decline_comment" is not null)`,
      },
      {
        name: 'session_notes_sent',
        expression: `"status" = 'draft' or "sent_at" is not null`,
      },
    ],
  }),
);

export type ISessionNote = InferEntity<typeof SessionNote>;
