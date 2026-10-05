import { Migration } from '@mikro-orm/migrations';

/**
 * Give a booking its written answer (D05, #27).
 *
 * Two additive nullable columns and one `CHECK`, so no existing row is touched and nothing is
 * tightened: a booking with no answer has two nulls, and a `CHECK` over a null column is
 * satisfied. `down` drops the constraint before the columns it reads.
 *
 * The length bound is spelled as two comparisons rather than `between`, because PostgreSQL
 * rewrites `between` and MikroORM then reports permanent schema drift.
 */
export class Migration20261005090000_written_answer extends Migration {
  override name = 'Migration20261005090000_written_answer';

  override up(): void | Promise<void> {
    this.addSql(`alter table "bookings" add column "written_answer" text null, add column "written_answer_at" timestamptz null;`);
    this.addSql(`alter table "bookings" add constraint "bookings_written_answer_length" check (length("written_answer") >= 1 and length("written_answer") <= 20000);`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "bookings" drop constraint if exists "bookings_written_answer_length";`);
    this.addSql(`alter table "bookings" drop column "written_answer", drop column "written_answer_at";`);
  }
}
