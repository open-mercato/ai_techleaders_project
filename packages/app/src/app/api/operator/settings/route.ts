import {
  ownedAction,
  parseJsonBody,
  platformSettingsUpdateSchema,
  type Cradle,
  type OperatorSettingsDto,
  type PlatformSettingsDetails,
} from '@devmentor/core';

export const dynamic = 'force-dynamic';

async function view(
  { mentorProfileService }: Cradle,
  settings: PlatformSettingsDetails,
): Promise<OperatorSettingsDto> {
  return { settings, outOfBounds: await mentorProfileService.listOutOfBounds(settings) };
}

/**
 * The platform's price policy (E05-S02). Operator only.
 *
 * `GET` returns the stored bounds and fee with the mentors whose current prices fall outside
 * them. `PUT` replaces the policy — `422` with field errors for an inverted bound or a fee
 * outside 0–100 — and answers with the same view, so the flagged list reflects the new
 * bounds at once. No mentor price is changed: R08 holds each mentor to the bounds on their
 * next save. Logged, because a change to money policy is an attributable act (R18).
 */
export const GET = ownedAction<OperatorSettingsDto>({
  role: 'operator',
  run: async (_req, cradle) => view(cradle, await cradle.platformSettingsService.details()),
});

export const PUT = ownedAction<OperatorSettingsDto>({
  role: 'operator',
  run: async (req, cradle) => {
    const input = await parseJsonBody(req, platformSettingsUpdateSchema);
    const settings = await cradle.platformSettingsService.update(input);
    cradle.logger.info(
      {
        operatorId: (await cradle.session)?.userId,
        feePercent: settings.feePercent,
        priceBounds: settings.priceBounds,
      },
      'operator updated the platform price policy',
    );
    return view(cradle, settings);
  },
});
