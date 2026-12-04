import { describe, expect, it } from 'vitest';
import { NOTIFICATION_KINDS } from '../entities/notifications/notification-kind';
import { Migration20261008133000_disputes } from '../../migrations/Migration20261008133000_disputes';
import { migrationSubject } from './migration-subject';

const migration = () => migrationSubject(Migration20261008133000_disputes);
const kindsList = (kinds: readonly string[]) => kinds.map((kind) => `'${kind}'`).join(', ');

describe('disputes migration', () => {
  it('creates the table with its partial index, restricting keys and checks, and widens the kinds', () => {
    const subject = migration();

    subject.up();

    expect(subject.name).toBe('Migration20261008133000_disputes');
    const queries = subject.getQueries().map(String);
    expect(queries[0]).toMatch(/^create table "disputes"/);
    expect(queries).toContain(
      `create unique index "disputes_open_booking_unique" on "disputes" ("booking_id") where "status" = 'open';`,
    );
    for (const key of ['booking_id', 'raised_by_id', 'resolved_by_id']) {
      expect(queries.find((query) => query.includes(`"disputes_${key}_foreign"`))).toContain('on delete restrict');
    }
    for (const name of ['disputes_resolution_complete', 'disputes_status_check', 'disputes_outcome_check']) {
      expect(queries.some((query) => query.includes(`"${name}"`))).toBe(true);
    }
    // The widened kind list is exactly the entity's vocabulary.
    expect(queries).toContain(
      `alter table "notifications" add constraint "notifications_kind_check" check ("kind" in (${kindsList(NOTIFICATION_KINDS)}));`,
    );
  });

  it('reverts by dropping the table and narrowing the kinds after deleting dispute notifications', () => {
    const subject = migration();

    subject.down();

    expect(subject.getQueries()).toEqual([
      'drop table if exists "disputes" cascade;',
      `delete from "notifications" where "kind" = 'dispute_resolved';`,
      'alter table "notifications" drop constraint "notifications_kind_check";',
      `alter table "notifications" add constraint "notifications_kind_check" check ("kind" in (${kindsList(NOTIFICATION_KINDS.filter((kind) => kind !== 'dispute_resolved'))}));`,
    ]);
  });
});
