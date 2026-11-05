import { describe, expect, it } from 'vitest';
import { occupiesTime } from './booking-occupancy';

const NOW = new Date('2026-10-05T12:00:00.000Z');

describe('occupiesTime', () => {
  it('holds the time for a confirmed booking, whatever its expiry says', () => {
    expect(occupiesTime({ status: 'confirmed', expiresAt: null }, NOW)).toBe(true);
    expect(occupiesTime({ status: 'confirmed', expiresAt: new Date(0) }, NOW)).toBe(true);
  });

  it('holds the time for a pending booking until its hold has lapsed', () => {
    expect(occupiesTime({ status: 'pending', expiresAt: new Date(NOW.getTime() + 1) }, NOW))
      .toBe(true);
    expect(occupiesTime({ status: 'pending', expiresAt: NOW }, NOW)).toBe(false);
  });

  it('fails closed on a pending booking with no expiry', () => {
    expect(occupiesTime({ status: 'pending', expiresAt: null }, NOW)).toBe(true);
    expect(occupiesTime({ status: 'pending' }, NOW)).toBe(true);
  });

  it('never holds the time for an expired or cancelled booking', () => {
    expect(occupiesTime({ status: 'expired', expiresAt: null }, NOW)).toBe(false);
    expect(occupiesTime({ status: 'cancelled', expiresAt: null }, NOW)).toBe(false);
  });
});
