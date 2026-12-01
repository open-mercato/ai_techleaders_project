# Run: fix #74 — stop offering booked slots, refuse removing a booked one

- **Requested:** `/om-auto-fix-issue 74` (bug route). The issue was assigned to @pkarw; the
  user confirmed the takeover, which was posted on the issue as a force-override comment.
- **Triage:** real and unfixed. `SlotService.listPublic`, `listOwner` and `remove` never read
  `bookings`. #53 added the overlap rule to the write path only (`BookingService.assertMentorFree`).

## What was done

- `core/services/bookings/booking-occupancy.ts` (new): `occupiesTime(booking, now)`, the one
  "does this booking still hold the time" predicate. `BookingService.assertMentorFree` now
  calls it, and so do the slot projections, so the panel and the server cannot disagree.
- `SlotService.listPublic`: adds `viableLengths` per slot. These are the lengths whose
  half-open interval hits no occupying booking of the mentor, on any slot. It runs one extra
  bounded query.
- `SlotService.listOwner`: adds `booking` (`{ id, lengthMinutes, status }` or `null`) per slot.
- `SlotService.remove`: refuses (409) a slot with an occupying booking, and the message names
  the session (length and date in UTC). A lapsed hold does not block removal.
- Mentor page (`m/[slug]`): a slot with no viable length is disabled with `Already booked.`
  The lead-time reason wins when both apply. A length that does not fit is disabled with
  `Runs into a session that is already booked.`, and a length chosen before switching to such
  a time stops counting as chosen.
- Mentor timetable (`/mentor/slots`): a new Booking column shows `Booked for N minutes`,
  `Held while the mentee pays` or `Not booked`. Booked rows offer no Remove action.
  *(Later changed, 2026-10-06: the badge now carries only `Booked` / `On hold` with the length or
  `Waiting for payment` on a muted line underneath — see
  `.ai/runs/2026-10-06-mobile-booking-badge-fit.md`.)*

- Review (fresh agent, `om-code-review`) requested one change: `BACKWARD_COMPATIBILITY.md` §1
  was stale. It was fixed in 4d7da7c, which also records the required `viableLengths` as a
  deliberate exception. The re-review approved.
- UI QA (`om-auto-qa-pr`, agent-browser, desktop and 375px) passed. It found that the
  "Available times" list still called a booked slot `Available`; fixed in 1090915 (`SlotTime`
  `booked` state). Evidence: `.ai/qa/artifacts_20261005-213116-pr83/`. The QA run also repaired
  `.ai/scripts/test-env-up.sh` for macOS launchd (kickstart, then poll for the pid).

## Validation

- `npm run typecheck`, `npm run lint` (0 errors), `npm run test:unit:coverage` (100% on all
  four metrics, 2391 tests), and `npm run build` all pass.
- Integration: new scenario in `mentor-booking.integration.test.ts`, and the exact-shape
  assertions in `availability` and `mentor-prices` were updated for `viableLengths`.

## Follow-ups

- The owner timetable marks only slots carrying their **own** booking. A slot covered by a
  neighbouring 50-minute session shows `Not booked` to the mentor. It is not offered to mentees, and
  removing it harms nobody.
