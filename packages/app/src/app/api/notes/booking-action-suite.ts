import type { Cradle, OwnedActionOptions } from '@devmentor/core';
import { ConflictError } from '@devmentor/core';
import type { Mock } from 'vitest';
import { describe, expect, it } from 'vitest';

const BOOKING_ID = '50000000-0000-4000-8000-000000000001';

/**
 * The cases every `POST /api/notes/[bookingId]/<action>` route owes: one POST with no role of
 * its own, the service called with the booking named in the address, no service call without
 * one, and a state refusal passed through for the envelope mapper. `send` and `approve` differ
 * only in the service method behind them, so they share this rather than repeat it.
 */
export function describeBookingAction({
  action,
  verb,
  route,
  options,
  cradle,
  service,
  result,
  refusal,
}: {
  action: string;
  verb: string;
  route: { dynamic: string; POST: unknown };
  options: () => OwnedActionOptions<unknown>;
  cradle: Cradle;
  service: Mock;
  result: unknown;
  refusal: string;
}): void {
  const request = () =>
    new Request(`https://devmentor.test/api/notes/${BOOKING_ID}/${action}`, { method: 'POST' });

  describe(`POST /api/notes/[bookingId]/${action}`, () => {
    it('is a single POST with no role of its own', () => {
      expect(route.dynamic).toBe('force-dynamic');
      expect(route.POST).toBe('POST');
      expect(options().role).toBeUndefined();
    });

    it(`${verb} the note of the session named in the address`, async () => {
      await expect(options().run(request(), cradle, { bookingId: BOOKING_ID })).resolves.toEqual(
        result,
      );
      expect(service).toHaveBeenCalledExactlyOnceWith(BOOKING_ID);
    });

    it('refuses an address with no booking id, before reaching the service', async () => {
      await expect(options().run(request(), cradle, undefined)).rejects.toMatchObject({
        code: 'not_found',
      });
      expect(service).not.toHaveBeenCalled();
    });

    it('passes a state refusal through for the envelope mapper', async () => {
      const conflict = new ConflictError(refusal);
      service.mockRejectedValue(conflict);

      await expect(options().run(request(), cradle, { bookingId: BOOKING_ID })).rejects.toBe(
        conflict,
      );
    });
  });
}
