# Run: documentation drift from the 2026-12-20 knowledge audit

Date: 2026-12-20
Kind: autonomous (scheduled `weekly-maintenance` workflow, step 2 "Drift dokumentacji")
Base: `master` @ `c0e0cc1`

## Requested

Take the contradictions from today's audit (`.ai/maintenance/2026-12-20-audit.md`) where it
is settled which version is true, and fix the documents that contradict it in one separate
PR. Change no code. List unresolved contradictions in the PR description as decisions for
the team.

## Done

- The audit window (2026-12-13 to 2026-12-20) had no merged PRs, so every item comes from
  the re-check of the K-xx register at `c0e0cc1`.
- K-25: `.ai/specs/2026-10-06-operator.md` said `Status: active` while S01 (#91), S02 (#93)
  and S03 (#94, `eb9c255`) are all merged. The header now says implemented. The file stays
  in `.ai/specs/` because `scripts/invite.ts` (code) and three specs link to its path; the
  same reason and decision as the E02 epic spec.
- K-25 (minor): the `resolve` contract said the service notifies both parties through
  `NotificationService`. The code emits `disputes.dispute.resolved` after the commit and the
  subscriber in `container.ts` calls `NotificationService.onDisputeResolved`. The spec now
  says that.
- K-26: added `Date`/`Status` headers to `2026-11-05-mentor-catalog-seeder.md` (PR #104) and
  `2026-12-04-setup-ready-dev-env.md` (PR #106) and moved both to `.ai/specs/implemented/`.
  Updated the one link to the setup spec in `.ai/lessons.md`. For the catalogue seeder I
  checked that both seeders, their tests and their `coverage.include` entries exist and that
  users/profiles are upserted; the browser-facing criteria 1, 2 and 5 were not re-run.
- Added the audit report itself (`.ai/maintenance/2026-12-20-audit.md`).

## Not done (team decisions, listed in the PR)

K-01, K-09, K-12 (implemented spec is immutable); K-02, K-03, K-22 (QA gate); K-04, K-13 and
the K-07/K-08/K-16 code comments (need code changes); K-10 and K-25 move (links from code);
K-11 (no spec for fix #74); K-23 (run-log format).

## Files touched

Documentation only: `.ai/specs/2026-10-06-operator.md`, two specs moved to
`.ai/specs/implemented/`, `.ai/lessons.md`, `.ai/maintenance/2026-12-20-audit.md`, this log.

## Outcome

One docs PR against `master`. No code changed.
