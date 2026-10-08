import { defineEntity, type InferEntity } from '@mikro-orm/core';
import { baseProperties } from '../base.entity';
import { defineSingletonEntity } from '../define';
import { User } from '../auth/user.entity';
import { Booking } from '../bookings/booking.entity';

const p = defineEntity.properties;

export const DISPUTE_STATUSES = ['open', 'resolved'] as const;
export type DisputeStatus = (typeof DISPUTE_STATUSES)[number];

/**
 * What the operator decided (D10/R09). `manual_refund` **records** a refund the operator made
 * by hand in the Stripe dashboard; the product never issues one.
 */
export const DISPUTE_OUTCOMES = ['no_refund', 'manual_refund'] as const;
export type DisputeOutcome = (typeof DISPUTE_OUTCOMES)[number];

/**
 * A quality dispute about a held session (E05-S03, D10/R09).
 *
 * `createdAt` is when it was raised. Every relation **restricts**: a dispute is a record of a
 * money-adjacent decision, and deleting the session or either person must not take it.
 *
 * The database arbitrates two invariants. `disputes_open_booking_unique` allows at most one
 * `open` dispute per booking — two parties raising at once get one row and one 409 — while a
 * resolved one does not block a later dispute. `disputes_resolution_complete` makes the
 * resolution all-or-nothing: `outcome`, `outcome_note`, `resolved_by_id` and `resolved_at`
 * are set together exactly when `status` is `resolved`.
 */
export const Dispute = defineSingletonEntity('Dispute', () =>
  defineEntity({
    name: 'Dispute',
    tableName: 'disputes',
    properties: {
      ...baseProperties,
      booking: () => p.manyToOne(Booking).deleteRule('restrict'),
      raisedBy: () => p.manyToOne(User).deleteRule('restrict'),
      reason: p.text(),
      status: p.enum(DISPUTE_STATUSES).default('open'),
      outcome: p.enum(DISPUTE_OUTCOMES).nullable(),
      outcomeNote: p.text().nullable(),
      resolvedBy: () => p.manyToOne(User).nullable().deleteRule('restrict'),
      resolvedAt: p.datetime().nullable(),
    },
    uniques: [
      {
        name: 'disputes_open_booking_unique',
        properties: ['booking'],
        where: { status: 'open' },
      },
    ],
    checks: [
      {
        name: 'disputes_resolution_complete',
        expression:
          '("status" = \'resolved\') = ("outcome" is not null) and ("status" = \'resolved\') = ("outcome_note" is not null) and ("status" = \'resolved\') = ("resolved_by_id" is not null) and ("status" = \'resolved\') = ("resolved_at" is not null)',
      },
    ],
  }),
);

export type IDispute = InferEntity<typeof Dispute>;
