import { Migration } from '@mikro-orm/migrations';

/**
 * Invitation batches of 20 (E05-S01, R17): a new `invitation_batches` table and a required
 * `invitations.batch_id` in place of the free-text `batch` label.
 *
 * One migration rather than expand-then-contract: the product is pre-launch and nothing
 * deployed reads the old column. Rows that predate batches are backfilled into batch `0`,
 * which is inserted only when there is at least one invitation (`having count(*) > 0`), and
 * whose opening instant is the earliest of those rows. The old labels are **not** carried
 * over — nothing reads them — so `down` restores the nullable `batch` column empty: a
 * recorded one-way loss (see the spec's Data Model).
 *
 * `gen_random_uuid()` is built into PostgreSQL 13+, so the backfill needs no extension.
 */
export class Migration20261008120000_invitation_batches extends Migration {

  override name = 'Migration20261008120000_invitation_batches';

  override up(): void | Promise<void> {
    this.addSql(`create table "invitation_batches" ("id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "number" int not null, "opened_by_id" uuid null, "resumed_at" timestamptz null, primary key ("id"));`);
    this.addSql(`alter table "invitation_batches" add constraint "invitation_batches_number_unique" unique ("number");`);
    this.addSql(`alter table "invitation_batches" add constraint "invitation_batches_opened_by_id_foreign" foreign key ("opened_by_id") references "users" ("id") on delete restrict;`);
    this.addSql(`alter table "invitation_batches" add constraint "invitation_batches_number_non_negative" check ("number" >= 0);`);

    this.addSql(`insert into "invitation_batches" ("id", "created_at", "updated_at", "number") select gen_random_uuid(), min("created_at"), now(), 0 from "invitations" having count(*) > 0;`);
    this.addSql(`alter table "invitations" add "batch_id" uuid null;`);
    this.addSql(`update "invitations" set "batch_id" = (select "id" from "invitation_batches" where "number" = 0);`);
    this.addSql(`alter table "invitations" alter column "batch_id" set not null;`);
    this.addSql(`alter table "invitations" drop column "batch";`);
    this.addSql(`alter table "invitations" add constraint "invitations_batch_id_foreign" foreign key ("batch_id") references "invitation_batches" ("id") on delete restrict;`);
    this.addSql(`create index "invitations_batch_index" on "invitations" ("batch_id");`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "invitations" add "batch" varchar(64) null;`);
    this.addSql(`alter table "invitations" drop constraint "invitations_batch_id_foreign";`);
    this.addSql(`drop index "invitations_batch_index";`);
    this.addSql(`alter table "invitations" drop column "batch_id";`);
    this.addSql(`drop table if exists "invitation_batches" cascade;`);
  }

}
