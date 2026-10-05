import type { Configuration } from '@mikro-orm/core';
import type { AbstractSqlDriver } from '@mikro-orm/postgresql';
import { describe, expect, it } from 'vitest';
import { Migration20261005091000_answer_posted_notification } from '../../migrations/Migration20261005091000_answer_posted_notification';

function migration(): Migration20261005091000_answer_posted_notification {
  return new Migration20261005091000_answer_posted_notification(
    undefined as unknown as AbstractSqlDriver,
    undefined as unknown as Configuration,
  );
}

describe('answer posted notification migration', () => {
  it('widens the notification kinds by one value', () => {
    const subject = migration();

    subject.up();

    expect(subject.name).toBe('Migration20261005091000_answer_posted_notification');
    expect(subject.getQueries()).toEqual([
      'alter table "notifications" drop constraint "notifications_kind_check";',
      `alter table "notifications" add constraint "notifications_kind_check" check ("kind" in ('booking_confirmed', 'booking_cancelled', 'payout_held', 'answer_posted'));`,
    ]);
  });

  it('narrows back after removing the rows the narrower check would refuse', () => {
    const subject = migration();

    subject.down();

    expect(subject.getQueries()).toEqual([
      `delete from "notifications" where "kind" = 'answer_posted';`,
      'alter table "notifications" drop constraint "notifications_kind_check";',
      `alter table "notifications" add constraint "notifications_kind_check" check ("kind" in ('booking_confirmed', 'booking_cancelled', 'payout_held'));`,
    ]);
  });
});
