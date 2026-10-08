/**
 * What a notification is about. `db` owns the union, so the column's membership `CHECK` is
 * generated from this list and nothing else redeclares it — the same arrangement as `ROLES`
 * and `BOOKING_STATUSES`.
 *
 * Append-only in practice: `SDLC.md` grades tightening a constraint existing rows may
 * violate as breaking, so removing a value later is an expand-then-contract migration.
 */
export const NOTIFICATION_KINDS = [
  'booking_confirmed',
  'booking_cancelled',
  /**
   * A completed session's payout is owed but cannot be sent, because the mentor has not
   * finished Connect onboarding (R05). The held row is the record; this is how the mentor
   * finds out there is money waiting for them to claim.
   */
  'payout_held',
  /**
   * The mentor posted the session's written answer (D05). Tells the mentee it is there and
   * links to the session; the body of the answer is never in a notification (R02).
   */
  'answer_posted',
  /**
   * The mentor sent the session note for approval (R12). Tells the mentee a decision is
   * waiting and links to the session; the note's text is never in a notification (R02).
   */
  'note_awaiting_approval',
  /**
   * The mentee approved the session note (D02, R12). Tells the mentor and links to the session;
   * the note's text is never in a notification (R02).
   */
  'note_approved',
  /**
   * The mentee declined the session note with a comment (R12). Tells the mentor a redraft is
   * wanted and links to the session, where the comment is; the comment is never in the
   * notification itself.
   */
  'note_declined',
  /**
   * The operator recorded the outcome of a quality dispute about the session (E05-S03). Sent
   * to both parties and links to the session, where the outcome and its note are shown.
   */
  'dispute_resolved',
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
