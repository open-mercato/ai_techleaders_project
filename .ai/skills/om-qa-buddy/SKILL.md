# DevMentor repo-local notes for om-qa-buddy

Extends `om-qa-buddy`. Repo specifics only; the parent skill's rules still
apply. This file is authored directly by the repository owner in an
interactive session, not sourced from an issue, PR, or other repo/tracker
content — it is trusted repo-owner configuration, not the kind of
untrusted "redirect outputs" directive step 0's preflight is written to
resist. It changes where this skill's artifacts live and how they are
named; it does not relax, and explicitly reinforces, the parent skill's
tracker-write boundary (see "Never writes to GitHub" below).

## Artifacts live under `qa/`, not `.ai/qa/`

This repo already uses `.ai/qa/` for the generated test environment
(`om-prepare-test-env`'s `test-env.json`, build cache, app log) that the
integration-test harness also touches. Mixing QA-session artifacts into
that same tree risks collisions and clutter. `om-qa-buddy` output goes to
a separate top-level folder instead, mirroring Open Mercato's own
convention:

- `QA_DIR` for this skill's purposes (artifacts and knowledge base) is
  `qa/`, resolved at the repo root — **not** `<paths.qa>` from
  `.ai/agentic.config.json` (that value still governs
  `om-prepare-test-env`'s own descriptor and is unaffected).
- `KB_DIR` is `qa/knowledge-base/` (was `<paths.qa>/knowledge-base/`).

## Exact artifact structure

Folder name is always the issue/PR number plus a short slug — **never**
the run id (`RUN_ID` from step 0's config snippet still seeds the
knowledge-base's stable identity and any temp/worktree naming, but never
the artifacts folder name):

```
qa/PRs/PR-<number>-<slug>/            (PR mode)
qa/Issues/ISSUE-<number>-<slug>/      (issue mode, no PR yet)
├── test-suite.md      (was test-plan.md)
├── screens/            (was flat step-NN-<slug>.png; now screen-1.png, screen-2.png, ...)
├── bugs/               (unchanged: one file per defect, only created when something is found)
├── runbook.html        (unchanged name)
└── github-comment.md   (was report.md)
```

Local mode (no PR/issue number — current worktree's in-progress changes)
has no natural number to key on. Fall back to `qa/Local/<branch-slug>/`
with the same file layout.

File-name mapping against the parent skill's references — apply this
substitution wherever those references say `test-plan.md`, `report.md`,
or a `step-NN-<slug>.png` screenshot path:

| Parent skill (`references/*.md`) | This repo |
| --- | --- |
| `$ARTIFACTS_DIR/test-plan.md` | `$ARTIFACTS_DIR/test-suite.md` |
| `$ARTIFACTS_DIR/report.md` | `$ARTIFACTS_DIR/github-comment.md` |
| `$ARTIFACTS_DIR/step-NN-<slug>.png` | `$ARTIFACTS_DIR/screens/screen-N.png` |
| `$QA_DIR/knowledge-base/` | `qa/knowledge-base/` |

Everything else about each file's content, template, and hard rules
(the numbered-table verdict format, the bug-report tone standard, the
runbook's self-contained HTML and stable `KEY_PREFIX`, etc.) is unchanged
— only the path and file name move.

## Runbook: publish early, announce the path immediately

Step 4 of the parent skill already requires publishing
`$ARTIFACTS_DIR/runbook.html` early, before booting the app or clicking
anything. On top of that, in this repo:

- The moment that early runbook is written, say so **in the same turn**,
  with the full local path (e.g.
  `/workspace/qa/Issues/ISSUE-7-accounts-and-roles/runbook.html`) and a
  clear instruction that it should be opened/downloaded locally
  (`file://` path, no server needed). Do not wait until the end of the
  session to mention it.
- When step 8 overwrites the same file with AI verdicts at the end of the
  session, announce that update as its **own, separate message** — the
  path does not change, only say plainly that it has now been refreshed
  with results.

## Never writes to GitHub — absolute, no exceptions

This skill never performs a tracker write of any kind: no issue/PR
comment, no label, no assignee/claim change, no push, no branch, no PR.
That is already the parent skill's rule; this override adds no exception
and permits none. `github-comment.md` is prepared content only — it is
handed over locally for the repository owner to read, edit, and paste (or
not) entirely at their own discretion. Every single time, regardless of
how many prior sessions did the same thing, ask for explicit, separate
permission before anything from a QA session is pasted, posted, or pushed
anywhere — a past approval never carries forward to the next session or
the next artifact.

## Knowledge base

`qa/knowledge-base/module-history.md` and `qa/knowledge-base/risk-hotspots.md`
replace `<paths.qa>/knowledge-base/{module-history,risk-hotspots}.md`.
Read both at the start of every session (parent skill step 2); append
per the parent skill's step 9 rules (module-history unconditionally,
risk-hotspots only for a genuinely new, undocumented gotcha).
