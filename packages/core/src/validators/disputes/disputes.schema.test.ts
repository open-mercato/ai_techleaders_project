import { describe, expect, it } from 'vitest';
import { DISPUTE_OUTCOMES } from '@devmentor/db';
import {
  disputeBookingQuerySchema,
  disputeCreateSchema,
  MAX_DISPUTE_TEXT_LENGTH,
} from './dispute-create.schema';
import { DISPUTE_OUTCOME_VALUES, disputeResolveSchema } from './dispute-resolve.schema';

const BOOKING_ID = '50000000-0000-4000-8000-000000000001';

describe('disputeCreateSchema', () => {
  it('accepts a session id and the trimmed reason', () => {
    expect(disputeCreateSchema.parse({ bookingId: BOOKING_ID, reason: '  It ended early.  ' })).toEqual({
      bookingId: BOOKING_ID,
      reason: 'It ended early.',
    });
  });

  it('refuses a malformed session id, a blank reason and an overlong one', () => {
    const fail = (body: unknown) => disputeCreateSchema.safeParse(body).error?.issues.map((issue) => issue.message);
    expect(fail({ bookingId: 'b-1', reason: 'x' })).toEqual(['This session could not be identified.']);
    expect(fail({ bookingId: BOOKING_ID, reason: '   ' })).toEqual(['Say what went wrong in the session.']);
    expect(fail({ bookingId: BOOKING_ID, reason: 'x'.repeat(MAX_DISPUTE_TEXT_LENGTH + 1) })).toEqual([
      `Keep it under ${MAX_DISPUTE_TEXT_LENGTH} characters.`,
    ]);
  });
});

describe('disputeResolveSchema', () => {
  it('offers exactly the outcomes the database allows', () => {
    expect(DISPUTE_OUTCOME_VALUES).toEqual(DISPUTE_OUTCOMES);
  });

  it('accepts an outcome with the note both parties will read', () => {
    expect(disputeResolveSchema.parse({ outcome: 'no_refund', outcomeNote: ' Covered. ' })).toEqual({
      outcome: 'no_refund',
      outcomeNote: 'Covered.',
    });
  });

  it('refuses a missing or unknown outcome and a blank note', () => {
    const fail = (body: unknown) => disputeResolveSchema.safeParse(body).error?.issues.map((issue) => issue.message);
    expect(fail({ outcome: 'automatic_refund', outcomeNote: 'x' })).toEqual(['Choose an outcome.']);
    expect(fail({ outcomeNote: 'x' })).toEqual(['Choose an outcome.']);
    expect(fail({ outcome: 'no_refund', outcomeNote: '' })).toEqual(['Write the note both parties will read.']);
    expect(fail({ outcome: 'no_refund', outcomeNote: 'x'.repeat(MAX_DISPUTE_TEXT_LENGTH + 1) })).toEqual([
      `Keep it under ${MAX_DISPUTE_TEXT_LENGTH} characters.`,
    ]);
  });
});

describe('disputeBookingQuerySchema', () => {
  it('accepts a uuid booking and refuses a missing or malformed one', () => {
    expect(disputeBookingQuerySchema.safeParse({ booking: BOOKING_ID }).success).toBe(true);
    expect(disputeBookingQuerySchema.safeParse({ booking: null }).success).toBe(false);
    expect(disputeBookingQuerySchema.safeParse({ booking: 'b-1' }).success).toBe(false);
  });
});
