import { defineEntity, type InferEntity } from '@mikro-orm/core';
import { baseProperties } from '../base.entity';
import { defineSingletonEntity } from '../define';
import { User } from '../auth/user.entity';

const p = defineEntity.properties;

/**
 * One batch of mentor invitations (E05-S01, R17).
 *
 * The batch is what the D18 stop rule is measured on, so it is a row rather than a label:
 * `createdAt` is the instant the operator opened it, and the 20-invitation cap is a counted
 * rule in `InvitationService` (`INVITATION_BATCH_SIZE`), not a column — a column could
 * disagree with the rows it claims to count.
 *
 * `number` is the human-facing name ("Batch 3"). `0` is reserved for the migration's
 * backfill of the invitations created by hand before batches existed; that is also the only
 * batch nobody opened in-product, so `openedBy` is nullable for it alone.
 *
 * `resumedAt` lifts the D18 stop for good. It is set by hand under R18 (and logged in the
 * shared note) until a later story records the decliner interviews in-product.
 */
export const InvitationBatch = defineSingletonEntity('InvitationBatch', () =>
  defineEntity({
    name: 'InvitationBatch',
    tableName: 'invitation_batches',
    properties: {
      ...baseProperties,
      number: p.integer().unique(),
      // Opening a batch is an attributable operator act; `restrict` keeps it attributable.
      openedBy: () => p.manyToOne(User).nullable().deleteRule('restrict'),
      resumedAt: p.datetime().nullable(),
    },
    checks: [
      { name: 'invitation_batches_number_non_negative', expression: '"number" >= 0' },
    ],
  }),
);

export type IInvitationBatch = InferEntity<typeof InvitationBatch>;
