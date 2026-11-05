import { describe, expect, it } from 'vitest';
import { User } from '../auth/user.entity';
import { PLATFORM_SETTINGS_ID, PlatformSettings } from './platform-settings.entity';

const meta = PlatformSettings.init().meta;
const properties = meta.properties;

describe('PlatformSettings entity', () => {
  it('maps the single policy row to platform_settings', () => {
    expect(meta.className).toBe('PlatformSettings');
    expect(meta.tableName).toBe('platform_settings');
    expect(Object.keys(properties).sort()).toEqual([
      'createdAt',
      'currency',
      'feePercent',
      'id',
      'maxPrice25Cents',
      'maxPrice50Cents',
      'minPrice25Cents',
      'minPrice50Cents',
      'updatedAt',
      'updatedBy',
    ]);
  });

  it('keys the row by a fixed integer the database never generates', () => {
    expect(PLATFORM_SETTINGS_ID).toBe(1);
    expect(properties.id.primary).toBe(true);
    expect(properties.id.autoincrement).toBe(false);
  });

  it('spells the bound columns the way mentor_profiles spells its prices', () => {
    expect(properties.minPrice25Cents.fieldNames).toEqual(['min_price_25_cents']);
    expect(properties.maxPrice25Cents.fieldNames).toEqual(['max_price_25_cents']);
    expect(properties.minPrice50Cents.fieldNames).toEqual(['min_price_50_cents']);
    expect(properties.maxPrice50Cents.fieldNames).toEqual(['max_price_50_cents']);
  });

  it('stores PLN only, and attributes the last change without ever cascading', () => {
    expect(properties.currency.items).toEqual(['PLN']);
    expect(properties.updatedBy.kind).toBe('m:1');
    expect(properties.updatedBy.nullable).toBe(true);
    expect(properties.updatedBy.deleteRule).toBe('restrict');
    expect(properties.updatedBy.entity).toBeDefined();
    expect(User.meta.className).toBe('User');
  });

  it('lets the database refuse a second row, an inverted bound and a fee outside 0-100', () => {
    expect(meta.checks.map((check) => check.name)).toEqual([
      'platform_settings_single_row',
      'platform_settings_bounds_25',
      'platform_settings_bounds_50',
      'platform_settings_fee_percent',
    ]);
    expect(meta.checks[0]).toEqual({ name: 'platform_settings_single_row', expression: '"id" = 1' });
    // Plain comparisons, never `between` (see `.ai/lessons.md`).
    expect(meta.checks.map((check) => check.expression).join(' ')).not.toContain('between');
  });
});
