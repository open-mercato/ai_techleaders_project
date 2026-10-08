import { Migration } from '@mikro-orm/migrations';

/**
 * The platform's price policy as one stored row (E05-S02, D09/R08, D11/R10).
 *
 * Creates `platform_settings` and inserts its only row (`id = 1`, enforced by a CHECK) from
 * the **compiled-in defaults** `config/env.ts` declares — PLN 90–600 for 25 minutes,
 * PLN 180–1200 for 50 minutes, a 20% fee. A migration cannot read the app's zod config, so a
 * deployment whose `.env` overrode `PLATFORM_PRICE_BOUNDS` or `PLATFORM_FEE_PERCENT` must
 * re-enter those values once on `/admin/settings` (see the PR's compatibility notes).
 *
 * Bounds and fee checks are written as plain comparisons, never `between` (`.ai/lessons.md`).
 * `down` drops the table; the environment variables are still parsed, so reverting the code
 * with it restores the previous behaviour.
 */
export class Migration20261008130000_platform_settings extends Migration {

  override name = 'Migration20261008130000_platform_settings';

  override up(): void | Promise<void> {
    this.addSql(`create table "platform_settings" ("id" int not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "min_price_25_cents" int not null, "max_price_25_cents" int not null, "min_price_50_cents" int not null, "max_price_50_cents" int not null, "fee_percent" int not null, "currency" text not null, "updated_by_id" uuid null, primary key ("id"));`);

    this.addSql(`alter table "platform_settings" add constraint "platform_settings_updated_by_id_foreign" foreign key ("updated_by_id") references "users" ("id") on delete restrict;`);
    this.addSql(`alter table "platform_settings" add constraint "platform_settings_single_row" check ("id" = 1);`);
    this.addSql(`alter table "platform_settings" add constraint "platform_settings_bounds_25" check ("min_price_25_cents" > 0 and "min_price_25_cents" <= "max_price_25_cents");`);
    this.addSql(`alter table "platform_settings" add constraint "platform_settings_bounds_50" check ("min_price_50_cents" > 0 and "min_price_50_cents" <= "max_price_50_cents");`);
    this.addSql(`alter table "platform_settings" add constraint "platform_settings_fee_percent" check ("fee_percent" >= 0 and "fee_percent" <= 100);`);
    this.addSql(`alter table "platform_settings" add constraint "platform_settings_currency_check" check ("currency" in ('PLN'));`);

    this.addSql(`insert into "platform_settings" ("id", "created_at", "updated_at", "min_price_25_cents", "max_price_25_cents", "min_price_50_cents", "max_price_50_cents", "fee_percent", "currency", "updated_by_id") values (1, now(), now(), 9000, 60000, 18000, 120000, 20, 'PLN', null);`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "platform_settings" cascade;`);
  }

}
