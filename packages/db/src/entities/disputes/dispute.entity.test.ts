import { describe, expect, it } from 'vitest';
import { User } from '../auth/user.entity';
import { Booking } from '../bookings/booking.entity';
import { DISPUTE_OUTCOMES, DISPUTE_STATUSES, Dispute } from './dispute.entity';

const meta = Dispute.init().meta;
const properties = meta.properties;

describe('Dispute entity', () => {
  it('maps a raised dispute and its resolution to disputes', () => {
    expect(meta.className).toBe('Dispute');
    expect(meta.tableName).toBe('disputes');
    expect(Object.keys(properties).sort()).toEqual([
      'booking',
      'createdAt',
      'id',
      'outcome',
      'outcomeNote',
      'raisedBy',
      'reason',
      'resolvedAt',
      'resolvedBy',
      'status',
      'updatedAt',
    ]);
  });

  it('opens by default and records only the two outcomes R09 allows', () => {
    expect(DISPUTE_STATUSES).toEqual(['open', 'resolved']);
    expect(properties.status.default).toBe('open');
    expect(DISPUTE_OUTCOMES).toEqual(['no_refund', 'manual_refund']);
    expect(properties.outcome.nullable).toBe(true);
    expect(properties.outcomeNote.nullable).toBe(true);
    expect(properties.resolvedAt.nullable).toBe(true);
    expect(properties.reason.nullable).toBeFalsy();
  });

  it('restricts every relation, so no session or person takes a dispute with it', () => {
    for (const relation of [properties.booking, properties.raisedBy, properties.resolvedBy]) {
      expect(relation.kind).toBe('m:1');
      expect(relation.deleteRule).toBe('restrict');
      expect(relation.entity).toBeDefined();
    }
    expect(properties.booking.nullable).toBeFalsy();
    expect(properties.raisedBy.nullable).toBeFalsy();
    expect(properties.resolvedBy.nullable).toBe(true);
    expect(Booking.meta.className).toBe('Booking');
    expect(User.meta.className).toBe('User');
  });

  it('lets the database keep one open dispute per booking and an all-or-nothing resolution', () => {
    expect(meta.uniques).toEqual([
      { name: 'disputes_open_booking_unique', properties: ['booking'], where: { status: 'open' } },
    ]);
    expect(meta.checks.map((check) => check.name)).toEqual(['disputes_resolution_complete']);
    for (const column of ['outcome', 'outcome_note', 'resolved_by_id', 'resolved_at']) {
      expect(meta.checks[0]?.expression).toContain(`("status" = 'resolved') = ("${column}" is not null)`);
    }
  });
});
