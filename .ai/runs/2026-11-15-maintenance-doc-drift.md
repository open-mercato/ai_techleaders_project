# Run: documentation drift from the 2026-11-15 knowledge audit

Date: 2026-11-15
Kind: autonomous (scheduled `weekly-maintenance` workflow, step 2 "Drift dokumentacji")
Base: `master` @ `88110ca`

## Requested

Take the contradictions from today's audit (`.ai/maintenance/2026-11-15-audit.md`, which
carries forward K-01…K-24 from the 2026-11-06 report) where it is settled which version is
true, and fix the documents that contradict it in one separate PR. Change no code. List
unresolved contradictions in the PR description as decisions for the team.

## Done

- Re-checked the fixes already drafted in the open PRs #97/#99 against the code at `88110ca`
  (`invitation.service.ts` openBatch/createInBatch/resend refusals and the report window,
  `invitations-client.tsx` `Open batch N`, `platform-settings.entity.ts` `currency` enum,
  `platform-settings-update.schema.ts` PLN amounts, `qa-session.seeder.ts` six fixtures,
  `payment.service.ts` fee from `platform_settings`, `scripts/invite.ts` `create` refusal).
  All matched. Carried them onto a fresh branch from `master`, **without** the conflicting
  `.ai/maintenance/2026-11-06-audit.md` (K-24), so this PR replaces both.
- Fixed: K-05, K-06, K-07 (docs half), K-08 (docs half), K-10 (four story specs moved to
  `implemented/`), K-11 (spec text), K-14, K-15, K-16 (docs half), K-17, K-19, K-20, K-21,
  K-03 and K-02 (correction in the PR #83 run log).
- Changed #99's epic-spec header: it said "implemented" but left the file in `.ai/specs/`.
  The header now says why it has not moved (two code files link to its path).
- The PR #83 run-log correction no longer links to an audit file that is not in `master`.

## Not done (team decisions, listed in the PR)

K-01, K-09, K-12 (implemented spec is immutable, needs a superseding spec or an exception);
K-02/K-22 (QA gate skipped on #83, #91, #93); K-04, K-07, K-08, K-16 code comments (code is
out of scope); K-11 (no spec for fix #74); K-23 (run-log format); moving the epic spec;
closing #97/#99 (K-24). K-13 is outside `master`.

## Files touched

Documentation only: `.ai/specs/**`, `.ai/runs/**` (existing logs: source-spec paths and
corrections), `.ai/qa/MENTOR-PROFILE/…-001…md`, `.ai/lessons.md`, `AGENTS.md`,
`BACKWARD_COMPATIBILITY.md`, `docs/DEVELOPMENT.md`, `docs/security/threat-model.md`,
`.env.example` (comments only), `prototypes/devmentor-journey/README.md`.

## Outcome

PR opened against `master`; no code, test or config value changed.
