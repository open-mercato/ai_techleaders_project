import type { EntityProperty } from '@mikro-orm/core';
import { describe, expect, it } from 'vitest';
import { entities } from '../index';
import { Booking } from '../bookings/booking.entity';
import { MAX_DECLINE_COMMENT_LENGTH as COMMENT_LIMIT, MAX_NOTE_LENGTH as LIMIT } from './note-limits';
import { MAX_DECLINE_COMMENT_LENGTH, MAX_NOTE_LENGTH, SessionNote } from './session-note.entity';
import { LIVE_NOTE_STATUSES, NOTE_STATUSES } from './session-note-status';

function typeName(property: EntityProperty): string {
  const { type } = property as unknown as { type: string | { name: string } };
  return typeof type === 'string' ? type : type.name;
}

const meta = SessionNote.init().meta;
const properties = meta.properties;

describe('note statuses', () => {
  it('names four states, of which exactly two are live', () => {
    expect(NOTE_STATUSES).toEqual(['draft', 'awaiting_approval', 'approved', 'declined']);
    expect(LIVE_NOTE_STATUSES).toEqual(['draft', 'awaiting_approval']);
    expect(NOTE_STATUSES).toEqual(expect.arrayContaining([...LIVE_NOTE_STATUSES]));
  });
});

describe('SessionNote entity', () => {
  it('maps one version of one note', () => {
    expect(meta.className).toBe('SessionNote');
    expect(meta.tableName).toBe('session_notes');
    expect(Object.keys(properties).sort()).toEqual([
      'body',
      'booking',
      'createdAt',
      'decidedAt',
      'declineComment',
      'id',
      'sentAt',
      'status',
      'updatedAt',
      'version',
    ]);
  });

  it('is registered for ORM discovery', () => {
    expect(entities).toContain(SessionNote);
  });

  it('hangs off the booking and restricts its deletion, because the note is the mentor asset', () => {
    expect(properties.booking.kind).toBe('m:1');
    expect(properties.booking.nullable).toBeFalsy();
    expect(properties.booking.deleteRule).toBe('restrict');
    expect(properties.booking.entity).toBeDefined();
    expect(Booking.meta.className).toBe('Booking');
  });

  it('starts as a draft with no decision stamped', () => {
    expect(typeName(properties.version)).toBe('IntegerType');
    expect(properties.status.enum).toBe(true);
    expect(properties.status.items).toEqual([...NOTE_STATUSES]);
    expect(properties.status.default).toBe('draft');
    expect(properties.declineComment.nullable).toBe(true);
    expect(properties.sentAt.nullable).toBe(true);
    expect(properties.decidedAt.nullable).toBe(true);
    expect(typeName(properties.body)).toBe('TextType');
    expect(properties.body.nullable).toBeFalsy();
  });

  it('shares one length bound between the column and the browser-safe subpath', () => {
    expect(MAX_NOTE_LENGTH).toBe(20000);
    expect(LIMIT).toBe(MAX_NOTE_LENGTH);
    expect(MAX_DECLINE_COMMENT_LENGTH).toBe(2000);
    expect(COMMENT_LIMIT).toBe(MAX_DECLINE_COMMENT_LENGTH);
  });

  it('lets the database arbitrate versions, live drafts and approval', () => {
    expect(meta.uniques).toEqual([
      { name: 'session_notes_booking_version_unique', properties: ['booking', 'version'] },
      {
        name: 'session_notes_live_booking_unique',
        properties: ['booking'],
        where: { status: { $in: ['draft', 'awaiting_approval'] } },
      },
      {
        name: 'session_notes_approved_booking_unique',
        properties: ['booking'],
        where: { status: 'approved' },
      },
    ]);
  });

  it('bounds the body and ties a decline to its comment and a send to its stamp', () => {
    expect(meta.checks).toEqual([
      {
        name: 'session_notes_body_length',
        // Two comparisons rather than `between`; see the entity.
        expression: 'length("body") >= 1 and length("body") <= 20000',
      },
      {
        name: 'session_notes_decline_comment',
        expression: `("status" = 'declined') = ("decline_comment" is not null)`,
      },
      { name: 'session_notes_sent', expression: `"status" = 'draft' or "sent_at" is not null` },
    ]);
  });
});
