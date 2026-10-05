**Title:** Mentor workspace shows an error alert, not an onboarding empty state, for a mentor with no profile yet

## Proposed solution

When a signed-in user holding the `mentor` role has no mentor profile row at all (a
legitimate state — an operator who is also a mentor but has not set up a profile,
per the seeder's own documentation of this case), the Mentor workspace page currently
shows a red-styled alert reading "Your mentor profile does not exist." with a "Try
again" button. That reads as a transient failure to retry, not as "you haven't set
up your profile yet." A mentor who does have a profile (even an incomplete one) sees
a friendlier "Complete your bookable offer" checklist instead. The no-profile case
should use the same family of feedback component as an onboarding empty state (a
"Set up your mentor profile" call to action), not the error/retry component.

## Specification

Not sure — this falls under mentor-profile management (E02), not E01 (accounts and
roles), which is what was in scope for this QA session. No spec was checked for E02's
mentor-profile empty/error states.

## Additional context

Observed while testing issue #7 (E01 — Accounts and roles) acceptance criteria on
`mock-operator`, a seeded persona that intentionally holds `mentor` + `operator` with
no mentor profile (`packages/db/src/seeders/database.seeder.ts` documents this as
"a mentor without one is legitimate, as Mock Operator shows"). Reproduced once, browser:
headless Chrome for Testing 154.0.8037.57 (via agent-browser). Screenshot:
`screens/screen-4.png`. Not blocking E01's verdict — the role guard
and cross-surface navigation this session was checking both worked correctly; only the
feedback-component choice on that page looks like the wrong one for this state.
