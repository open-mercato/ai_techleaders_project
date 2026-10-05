import type { Configuration } from '@mikro-orm/core';
import type { AbstractSqlDriver } from '@mikro-orm/postgresql';
import { describe, expect, it } from 'vitest';
import { Migration20261005094000_note_decision_notifications } from '../../migrations/Migration20261005094000_note_decision_notifications';

function migration(): Migration20261005094000_note_decision_notifications {
  return new Migration20261005094000_note_decision_notifications(
    undefined as unknown as AbstractSqlDriver,
    undefined as unknown as Configuration,
  );
}

describe('note decision notifications migration', () => {
  it('widens the notification kinds by the two decisions', () => {
    const subject = migration();

    subject.up();

    expect(subject.name).toBe('Migration20261005094000_note_decision_notifications');
    expect(subject.getQueries()).toEqual([
      'alter table "notifications" drop constraint "notifications_kind_check";',
      `alter table "notifications" add constraint "notifications_kind_check" check ("kind" in ('booking_confirmed', 'booking_cancelled', 'payout_held', 'answer_posted', 'note_awaiting_approval', 'note_approved', 'note_declined'));`,
    ]);
  });

  it('narrows back after removing the rows the narrower check would refuse', () => {
    const subject = migration();

    subject.down();

    expect(subject.getQueries()).toEqual([
      `delete from "notifications" where "kind" in ('note_approved', 'note_declined');`,
      'alter table "notifications" drop constraint "notifications_kind_check";',
      `alter table "notifications" add constraint "notifications_kind_check" check ("kind" in ('booking_confirmed', 'booking_cancelled', 'payout_held', 'answer_posted', 'note_awaiting_approval'));`,
    ]);
  });
});
