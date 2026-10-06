# Complete the DevMentor design system and prototype

Date: 2026-10-05

## Problem and goal

E01 and E02 have connected screen handoffs. The rest of the prototype still skips cancellation, operator tasks and the mentor's authorship of answers and private notes. Some session screens let the wrong participant perform an action. Finish the designed E01–E05 journeys using the existing visual system, rather than treating isolated stories as completed flows.

## Non-goals

No production backend, real email, credentials, Stripe integration or publication. Existing approved search and review designs remain. Prototype data remains fictional and resets on reload. Preserve review comments and stable screen IDs.

## Approach

- Keep the existing foundations and component families. Add reusable compositions only where a product task needs them.
- Connect operator invitation, settings and dispute screens (s30–s32) to local validated state, including failure/retry and permission handling.
- Complete the session lifecycle following `2026-10-01-sessions-notes.md`: explicit upcoming, active and ended previews; mentor-written answer from the session start, replaceable until note approval; answer and note bodies of 1–20,000 characters; notes available after the answer, including during the session; explicit approval confirmation; mentor-drafted and revised private note; mentee approval or decline; cancellation consequences and result. Append s33–s35 for answer authoring, note drafting and cancellation.
- Add the missing booking notification screen (s36), with read state and a route to the relevant session.
- Enforce participant actions in the prototype model and presentation. Keep mutations and state scoped to the selected session/account, including when switching roles.
- Reuse shared DS tokens, full-width auth actions, right-aligned form footers, labelled icons and responsive layouts. Include recovery and empty states in Storybook.
- Provide an E03–E05 screen/state/component handoff, and update the existing gap list and README to describe what was actually verified.

## Acceptance criteria

1. A reviewer can go from finding a mentor to selection, sign-in, payment outcome, sessions and notification, without dead-end primary actions. Payment failure and slot conflict remain recoverable.
2. A mentee can preview free (at least 24 hours before) and late cancellation with explicit amounts, retain the reservation after a failed request and see the cancelled outcome only after success. A mentor cannot cancel as the mentee.
3. Session previews distinguish time states. Only the two session participants see session content. Mentor answer and note authoring lead to the mentee's reading and approval views; the mentee cannot edit as mentor and the mentor cannot approve as mentee. Changes and version history survive demo account switching within the run.
4. An operator can create a local invitation, inspect batch progress, save validated price/fee settings and record a dispute outcome. Failed saves retain inputs. Recording an outcome never implies a refund. Nonoperators cannot see operator content or mutate it.
5. New shared components have documented stories for normal, pending, empty and recovery states where relevant. Changed production UI and prototype model behavior have explicit coverage entries and 100% metrics.
6. Existing screen IDs, DS branding, fonts, spacing rules and review-comment operations remain intact. The changed flows are checked on desktop and at 320px in light/dark with keyboard navigation.
7. Typechecks, lint, unit coverage, prototype tests, production build and Storybook build pass. Report any unmet criterion instead of calling the work complete.
