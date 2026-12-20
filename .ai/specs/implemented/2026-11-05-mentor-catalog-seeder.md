# Mentor catalogue and operator workspace seeders

Date: 2026-11-05
Status: implemented on PR #104 (`aff739b`, merged 2026-12-04 as `8e48dfd`).

## Problem / Goal

A fresh database has one bookable mentor at most (`mock-mentor`, and only after it
publishes slots by hand), so `/mentors`, the stack-tag filter, mentor pages and the
booking flow cannot be looked at with realistic variety. Manual QA and demos need a
catalogue of several published mentors with different stacks, experience, prices and
availability, created in one command.

## Non-goals

- No bookings, payouts, reviews or messages: the catalogue only. Session states stay
  the job of `QaSessionSeeder` (`db:seed:sessions`).
- No change to `npm run db:seed`. Its nearly empty catalogue is a state the E02/E03
  integration tests and screens assert on.
- No Stripe Connect onboarding (`payoutsEnabled` stays `false`; booking does not need it).

## Approach

`packages/db/src/seeders/mentor-catalog.seeder.ts` exports `MentorCatalogSeeder`, run with
`npm run db:seed:mentors` (`mikro-orm seeder:run --class MentorCatalogSeeder`).

- Eight fixed mentor fixtures. Each has an email under `@catalog.devmentor.test`, which
  is the fixture key, plus an explicit slug, headline, bio, years of experience, public
  work URL, one to three stack tags from the `StackTags` vocabulary, and 25/50-minute
  prices inside the default `PLATFORM_PRICE_BOUNDS` (two of them sit exactly on the
  bounds).
- Users get `roles: ['mentor']`, a verified email and the seed password, so a tester can
  sign in as any of them with `SEED_PASSWORD`.
- Profiles are published (`publishedAt` set) and each gets a distinct
  `lastPublishedAvailabilityAt`, so the catalogue order is deterministic.
- Slots: for each of the next 14 UTC days, the fixture's weekdays and UTC hours (all
  ≥ 06:00, so the earliest is always beyond the 2-hour booking lead time).
- **Re-runnable without deletes.** Users and profiles are upserted by email in the same
  way `DatabaseSeeder` does it: identity and offer fields are reconciled, while
  `publishedAt`, `emailVerifiedAt` and `passwordHash` are only filled in when absent.
  Slots are only *added*. An instant that already has an active slot is skipped, so a
  re-run tops the window up without duplicating rows or touching a slot somebody booked.

### Operator workspace (`npm run db:seed:operator`)

Requested in the same session: "create all mock data for mock operator". The mock operator
holds `operator` and `mentor` but has no mentor profile after `db:seed`, so every
`/mentor/*` screen and most `/admin/*` screens are empty when you sign in as it.
`OperatorWorkspaceSeeder` (`operator-workspace.seeder.ts`) fills them:

- A published profile for the operator (slug `mock-operator`), with both prices and two
  weeks of slots, through the same `upsertPublishedOffer` the catalogue uses.
- Nine bookings with the mock mentee, keyed by `stripe_checkout_session_id =
  operator-fixture-*`: two upcoming, one open now, one ended with the answer owed, one
  with a note awaiting approval, one approved, one declined twice, one cancelled and
  refunded, one expired unpaid. Paid bookings carry the 20% fee split.
- Held, transferred and failed payouts, plus read and unread notifications for the operator.
- One invitation batch opened by the operator with six invitations: two pending, one
  expired, one revoked, one accepted and published (the operator), and one accepted but
  not published (the mock mentor). Keyed by a deterministic token hash.
- Re-run: fixture bookings are deleted with their messages, notes, payouts, notifications
  and slot before being recreated (the `QaSessionSeeder` approach). Fixture invitations
  are replaced inside the batch the previous run used.

## Acceptance criteria

1. `npm run db:seed:mentors` after `npm run db:seed` lists all eight mentors on
   `/mentors` with both prices and a next available time.
2. Each stack-tag filter on `/mentors` returns at least one seeded mentor.
3. Running it twice creates no duplicate users, profiles or slots.
4. Every price is within the default platform bounds, and every slot is in the future
   and more than two hours away.
5. After `npm run db:seed:operator`, signing in as `mock-operator` shows sessions,
   payouts, notifications and a published profile under `/mentor`, a batch with six
   invitations under `/admin/invitations` and a session declined twice under
   `/admin/session-notes`. A second run leaves the row counts unchanged.
6. `npm run test:unit:coverage` is 100% for both new files, which are listed in
   `coverage.include`.
