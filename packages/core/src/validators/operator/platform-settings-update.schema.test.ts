import { describe, expect, it } from 'vitest';
import { platformSettingsUpdateSchema } from './platform-settings-update.schema';

const valid = { min25: 90, max25: 600, min50: 180, max50: 1_200, feePercent: 20 };

function errorsFor(body: unknown): Record<string, string[]> {
  const result = platformSettingsUpdateSchema.safeParse(body);
  if (result.success) return {};
  const errors: Record<string, string[]> = {};
  for (const issue of result.error.issues) (errors[issue.path.join('.')] ??= []).push(issue.message);
  return errors;
}

describe('platformSettingsUpdateSchema', () => {
  it('accepts whole PLN bounds and a whole-percent fee, coercing form strings', () => {
    expect(platformSettingsUpdateSchema.parse(valid)).toEqual(valid);
    expect(
      platformSettingsUpdateSchema.parse({ ...valid, min25: '90', feePercent: '0' }),
    ).toEqual({ ...valid, feePercent: 0 });
    expect(platformSettingsUpdateSchema.parse({ ...valid, min25: 600, feePercent: 100 }).min25).toBe(600);
  });

  it('refuses a minimum above its maximum, per length', () => {
    expect(errorsFor({ ...valid, min25: 601 }).min25).toEqual([
      'The 25-minute minimum cannot be above its maximum.',
    ]);
    expect(errorsFor({ ...valid, min50: 1_201 }).min50).toEqual([
      'The 50-minute minimum cannot be above its maximum.',
    ]);
  });

  it('refuses zero, negative, fractional, missing and oversized amounts', () => {
    expect(errorsFor({ ...valid, min25: 0 }).min25).toEqual(['Enter an amount above PLN 0.']);
    expect(errorsFor({ ...valid, max50: -5 }).max50).toContain('Enter an amount above PLN 0.');
    expect(errorsFor({ ...valid, max25: 99.5 }).max25).toEqual([
      'Use a whole PLN amount, with no decimals.',
    ]);
    expect(errorsFor({ ...valid, min50: undefined }).min50).toEqual(['Enter a whole PLN amount.']);
    expect(errorsFor({ ...valid, max50: 21_474_837 }).max50).toEqual(['Enter at most PLN 21474836.']);
  });

  it('refuses a fee of -1, 101, a fraction or nothing', () => {
    expect(errorsFor({ ...valid, feePercent: -1 }).feePercent).toEqual(['The fee cannot be below 0%.']);
    expect(errorsFor({ ...valid, feePercent: 101 }).feePercent).toEqual(['The fee cannot be above 100%.']);
    expect(errorsFor({ ...valid, feePercent: 12.5 }).feePercent).toEqual([
      'Use a whole percent, with no decimals.',
    ]);
    expect(errorsFor({ ...valid, feePercent: undefined }).feePercent).toEqual([
      'Enter the fee as a whole percent.',
    ]);
  });
});
