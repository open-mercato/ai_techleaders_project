# Run: documentation drift from the 2026-12-27 knowledge audit

Date: 2026-12-27
Kind: autonomous (scheduled `weekly-maintenance` workflow, step 2 "Drift dokumentacji")
Base: `master` @ `c0e0cc1`

## Requested

Take the contradictions from today's audit (`.ai/maintenance/2026-12-27-audit.md`) where it
is settled which version is true, and fix the documents that contradict it in one separate
PR. Change no code. List unresolved contradictions in the PR description as decisions for
the team.

## Done

- The audit has no new contradictions: nothing was merged in its window. The only settled
  ones fixable in documents, K-25 and K-26, are already fixed in open PR #107, so this run
  updated that PR instead of opening a duplicate.
- Added today's audit report.
- Corrected `.ai/maintenance/2026-12-20-audit.md`: `master` @ `c0e0cc1` has 17 active specs,
  not 16 (recounted with `git ls-tree`).

## Not done

The other 14 items need a code change, a new spec or a team decision. They are listed in the
description of PR #107.

## Files touched

`.ai/maintenance/2026-12-27-audit.md`, `.ai/maintenance/2026-12-20-audit.md`, this log.

## Outcome

One commit on the branch of PR #107. No code changed.
