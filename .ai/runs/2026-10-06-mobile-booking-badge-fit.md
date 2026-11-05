# Run: fit the published-times booking badges on a phone

- **Requested:** a screenshot of the mentor `Available times` table at phone width with the
  message "Popraw na mobile budge bo nie mieszczą się" — the booking badges do not fit.
- **Where it was:** the screenshot showed PR #83's `Booking` column, not master. The branch
  `fix/issue-74-stop-offering-booked-slots` was checked out and the fix committed there.

## Diagnosis

`.dm-badge` (`packages/ui/src/supporting-components.css:2`) is `white-space: nowrap` and
`flex-shrink: 0`. It is a chip, not a paragraph — it will never wrap and never shrink. The
`#74` work put two sentences inside one:

- `Booked for 25 minutes`
- `Held while the mentee pays`

`.dm-table` is `min-width: 480px` inside the `.dm-table-scroll` region, and on a 375px phone
that region is only 281px wide. Both badges ran past its right edge and were clipped
mid-word, which is what the screenshot showed.

The `480px` floor is not the bug and was deliberately left alone. `.dm-product-panel` carries
`overflow-wrap: anywhere`, so with the floor removed the table collapses to its character-level
min-content and the date column renders one letter per line. Measured: columns go to
`[44, 95, 142]`px and `7 October 2026 at 10:00 (UTC)` breaks vertically. The floor is what
keeps `anywhere` from shredding table cells; the horizontal scroll region is the intended
escape hatch.

## What was done

`packages/app/src/app/(mentor)/mentor/slots/mentor-slots-client.tsx` — `BookingState` now puts
the state word in the badge and the detail in a `dm-product-muted` line underneath, where it
wraps:

| before (one badge)           | after                                     |
| ---------------------------- | ----------------------------------------- |
| `Booked for 25 minutes`      | `Booked` badge + `25 minutes`             |
| `Held while the mentee pays` | `On hold` badge + `Waiting for payment`   |

`Not booked` is unchanged. The `#74` test assertions were updated to the new copy, and
`.ai/lessons.md` records the rule so the next badge is not written as a sentence.

## Evidence

Measured in Chrome at a 375px viewport, against the real compiled CSS chunk from
`npm run build` with the real `MentorSlotsClient` markup (the app itself could not be booted —
this machine has no Docker and no PostgreSQL):

| badge                        | right edge | scroll viewport edge | clipped |
| ---------------------------- | ---------- | -------------------- | ------- |
| `Booked for 25 minutes`      | 340px      | 329px                | yes     |
| `Held while the mentee pays` | 370px      | 329px                | yes     |
| `Booked`                     | 315px      | 329px                | no      |
| `On hold`                    | 316px      | 329px                | no      |

Screenshot: `.ai/qa/artifacts_20261005-213116-pr83/step-08-mentor-slots-badges-mobile-after.png`
(compare with `step-07-mentor-slots-booked-row-mobile.png`, the clipped before).

Gate: `npm run lint` (0 errors), `npm run typecheck`, `npm run build`,
`npm run test:unit:coverage` — 211 files, 2394 tests, per-file 100% gate passed.

## Follow-ups

- The screenshot is a static render of the real component with the real stylesheet, not a live
  app walkthrough. If a machine with Docker is available, re-shoot the live page before merge.
- Unchanged and pre-existing: at 375px the table still scrolls horizontally, so the
  `Remove time` column and the last ~2px of `Not booked` sit past the fold. That is the DS
  scroll-region pattern, not a regression from #74. A stacked card layout for `.dm-table`
  under ~520px would remove it for every admin table and is worth its own spec.
