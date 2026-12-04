# 2026-11-06 — weekly maintenance (re-run), step 2: documentation drift

**Requested:** take the contradictions from today's audit (`.ai/maintenance/2026-11-06-audit.md`)
whose true version is established, fix the documents that contradict it in one separate PR without
changing code, and list the unresolved contradictions in the PR description as team decisions.

**Context:** this is the second audit run of the day against the same code (`origin/master` @
`88110ca`). The first run's fixes are on the still-open PR #97
(`docs/maintenance-2026-11-06-drift`), which already corrects every resolved contradiction except
the ones below. This PR is stacked on #97 so it neither duplicates it nor collides with it on the
audit report's path.

**Rule used:** same as #97. Where the audit shows merged code as evidence and nothing marks that
code as a defect, the code is the true version. Code files (comments included), tests and specs in
`implemented/` were not edited.

**Fixed (document → true version):**

- K-16 (narrowed in the re-run) — `.env.example` and `docs/DEVELOPMENT.md` still said that changing
  `PLATFORM_FEE_PERCENT` affects later sessions only. The fee is read from the `platform_settings`
  row (`packages/core/src/services/payments/payment.service.ts:231-232`, `1645c0a`); the variable is
  only the seed value, so changing it changes no fee. Both now say so, and name `/admin/settings` as
  the place where a change takes effect for later sessions.
- Audit report — `.ai/maintenance/2026-11-06-audit.md` replaced with the re-verified version. #97's
  copy still lists K-18 (withdrawn: `test-env-up.sh:235` exits on a failed `kickstart`), the wrong
  K-13 comment claim, the wider K-16, and line numbers from the working branch instead of `master`.

**Checked and left alone:** `UPGRADE_NOTES.md:82` (a 0.1.0 release note, historical);
`BACKWARD_COMPATIBILITY.md:519-521` (the sentence is followed at once by the E05-S02 correction #97
added); `.ai/specs/2026-10-06-operator.md:50` (the spec's own "problem" section, describing the state
before S02).

**Files touched:** `.env.example` (comment only), `docs/DEVELOPMENT.md`,
`.ai/maintenance/2026-11-06-audit.md`, this log.

**Follow-ups:** the decisions in the PR description — K-01/K-09/K-12, K-02/K-22, K-03, K-04, K-11,
K-23, the code comments behind K-07/K-08/K-16, removing the `PLATFORM_*` variables, the epic-spec
move, K-13. K-18 is no longer one: drop it from #97's decision list.
