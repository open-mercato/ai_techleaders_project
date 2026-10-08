import { describe, expect, it } from 'vitest';
import { User } from '../auth/user.entity';
import { InvitationBatch } from './invitation-batch.entity';

const meta = InvitationBatch.init().meta;
const properties = meta.properties;

describe('InvitationBatch entity', () => {
  it('maps a numbered batch with its opener and the hand-set resume instant', () => {
    expect(meta.className).toBe('InvitationBatch');
    expect(meta.tableName).toBe('invitation_batches');
    expect(Object.keys(properties).sort()).toEqual([
      'createdAt',
      'id',
      'number',
      'openedBy',
      'resumedAt',
      'updatedAt',
    ]);
  });

  it('keeps the batch number unique and required', () => {
    expect(properties.number.unique).toBe(true);
    expect(properties.number.nullable).toBeFalsy();
  });

  it('attributes the opener, nullable only for the backfilled batch 0, and never cascades', () => {
    expect(properties.openedBy.kind).toBe('m:1');
    expect(properties.openedBy.nullable).toBe(true);
    expect(properties.openedBy.deleteRule).toBe('restrict');
    expect(properties.openedBy.entity).toBeDefined();
    expect(User.meta.className).toBe('User');
  });

  it('leaves the D18 stop in force until somebody records a resume', () => {
    expect(properties.resumedAt.nullable).toBe(true);
  });

  it('refuses negative batch numbers, keeping 0 for the backfill', () => {
    expect(meta.checks).toEqual([
      { name: 'invitation_batches_number_non_negative', expression: '"number" >= 0' },
    ]);
  });
});
