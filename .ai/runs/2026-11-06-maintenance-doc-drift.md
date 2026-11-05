# 2026-11-06 — weekly maintenance, step 2: documentation drift

**Requested:** take the contradictions from today's audit (`.ai/maintenance/2026-11-06-audit.md`)
whose true version is established, fix the documents that contradict it in one separate PR without
changing code, and list the unresolved contradictions in the PR description as team decisions.

**Rule used:** where the audit shows merged code (or GitHub state) as evidence and nothing marks the
code as a defect, the code is the true version and the document is corrected. Code files (including
comments), tests and specs already in `implemented/` were not edited; contradictions that need any of
those, or a product/process call, are listed as decisions.

**Fixed (document → true version):**

- K-05, K-15 — `.ai/specs/2026-10-06-operator.md` S01/S02 contract matches the code after `1b8f9b9`
  (open only when full, newest-batch-only and batch 0 closed, slot window `acceptedAt..publishDueAt`,
  expired test-batch row not resendable, `Open batch <n>`, `report` shape, `currency` enum, bounds in
  whole PLN).
- K-06 — invitations spec: `create` retired, batches shipped; epic spec notes the FK and `create`.
- K-07 (doc half) — `BACKWARD_COMPATIBILITY.md` §5 records the new `409` on `invite resend`.
- K-08 (doc half) — `mentor-prices` and the epic spec say the policy is the `platform_settings` row.
- K-10 — `availability-slots`, `mentor-page`, `mentor-prices`, `invitations` moved to
  `.ai/specs/implemented/` (statuses updated first; references rewritten). The epic spec's status is
  `implemented` but the file stays put — see decisions.
- K-11 (doc half) — epic spec: `viableLengths` is required, not additive.
- K-14 — `BACKWARD_COMPATIBILITY.md` and the operator spec point at `docs/DEVELOPMENT.md`, not the
  README; `npm run invite` added to the `AGENTS.md` scripts list.
- K-16 (doc half) — `.env.example`, `docs/DEVELOPMENT.md`, `BACKWARD_COMPATIBILITY.md`: the
  `PLATFORM_*` variables are still validated at startup, just no longer the policy.
- K-17 — threat model T-15 reflects `updated_by_id`/`updated_at` on `platform_settings`.
- K-19 — `availability-slots` no longer points at a non-existent "occupancy rule" section.
- K-20, K-02/K-03 (record half) — correction notes appended to the two #74/#83 run logs.
- K-21 — text-session spec records the six seeded fixtures.

**Files touched:** the ones above, `.ai/lessons.md` (new entry), this log, and the audit report
itself (carried over so the references resolve).

**Follow-ups:** the decisions list in the PR description (K-01, K-02, K-03, K-04, K-07/K-08/K-16 code
comments, K-09, K-11 spec, K-12, K-13, K-18, epic spec move).
