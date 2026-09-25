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
  (`file://` path, no server needed — see "Serve it over HTTP" below for
  the clickable-in-browser alternative). Do not wait until the end of the
  session to mention it.
- When step 8 overwrites the same file with AI verdicts at the end of the
  session, announce that update as its **own, separate message** — the
  path does not change, only say plainly that it has now been refreshed
  with results.

### Language: Polish, with the click path pre-filled per scenario

Write `runbook.html`'s visible content — headings, the plain-language
brief, every case's title/steps/expected result, the AI status lines, the
Bugs section — in **Polish**, regardless of the language the rest of the
session (chat, `test-suite.md`, `github-comment.md`, bug files, commit
messages) is written in. This is specific to the runbook: it is the one
artifact a human clicks through interactively, so it reads like something
prepared for a Polish-speaking tester, not translated after the fact.

Every case card's steps must already contain, inline, whatever the tester
needs to just click and type — not a description of where to find it:

- The **exact clickable URL** for each step that navigates somewhere
  (`<a href="{{ full local base URL }}/sign-in" target="_blank">...</a>`,
  not prose naming the page). Build it from the running test
  environment's `baseUrl` (the `om-prepare-test-env` descriptor step 5
  reads) plus the case's path.
- The **literal test data** the step needs — email, password, IDs,
  form values — as copy-pasteable text (a `<code>` span), never
  "wprowadź prawidłowy e-mail" or another paraphrase.

This is a general rule for every `om-qa-buddy` run in this repo, PR or
issue mode alike — not something to apply only when asked per session.

### Serve it over HTTP, not just as a local file

`runbook.html` is self-contained (no external requests — see the parent
skill's `references/runbook.md`), so opening it directly as a `file://`
path already works fully, including the Pass/Fail/Skip buttons. In
addition to stating that path, also serve the artifacts folder over plain
HTTP so it opens the same way as the app preview in the Web tab, both at
the early publish and again after the step 8 update:

1. Pick a free local port (probe a handful starting around 8090 rather
   than assuming one is free).
2. Start a static file server rooted at `$ARTIFACTS_DIR`, bound to
   `0.0.0.0` so the sandbox's port-forwarding (the same mechanism the
   app's own `[preview]` command in `openmercato.toml` relies on) has a
   chance to reach it: `python3 -m http.server <port> --bind 0.0.0.0` (or
   `npx --yes serve -l <port> .` if Python is unavailable), run in the
   background from inside `$ARTIFACTS_DIR`, logging to a temp file.
3. Verify it locally first (`curl -sS -o /dev/null -w '%{http_code}'
   http://127.0.0.1:<port>/runbook.html` should print `200`) before
   reporting anything.
4. Report the exact port and both URL forms
   (`http://127.0.0.1:<port>/runbook.html` and
   `http://0.0.0.0:<port>/runbook.html`) **honestly flagged as
   unverified from the user's side** — this skill can confirm the server
   answers locally, not that the sandbox's browser-facing proxy forwards
   an ad hoc port the same way it forwards the configured `[preview]`
   port. Ask the user to confirm it loads, and offer the plain `file://`
   path from the section above as the fallback that is always guaranteed
   to work, since it needs no server or port-forwarding at all.
5. Never repurpose the app's own `[preview]` port or edit
   `openmercato.toml` for this — that port is reserved for the running
   app itself, which this skill's step 5 also needs at the same time.
6. Stop the static server during step 10 teardown, same as everything
   else this run started.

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
