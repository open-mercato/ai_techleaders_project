# Run plan — E07 public home page

**Started:** 2026-10-06T13:08:02Z
**Skill:** `om-auto-create-pr-loop` (spec-implementation run)
**Issue:** [#85](https://github.com/open-mercato/ai_techleaders_project/issues/85) — E07 — Public home page
**Branch:** `feat/e07-public-home-page`
**Base:** `master`
**Source spec:** `.ai/specs/2026-10-06-home-page.md` (authored by Step 1.1 of this run)

## Tasks

> Authoritative status table. `Status` is one of `todo` or `done`. On landing a Step, flip `Status` to `done` and fill the `Commit` column with the short SHA. The first row whose `Status` is not `done` is the resume point for `om-auto-continue-pr-loop`. Step ids and `Exec` cells are immutable once the plan is committed — per-Step commits touch only `Status` and `Commit`.
>
> A commit cannot contain its own SHA, so a Step's commit flips `Status` to `done` and leaves `Commit` as `pending`; the next checkpoint commit backfills the real short SHAs. `Status` stays authoritative for resume at every moment.

| Phase | Step | Title | Exec | Status | Commit |
|-------|------|-------|------|--------|--------|
| 1 | 1.1 | Write the home-page implementation spec | inline | done | `2ef84b3` |
| 2 | 2.1 | Home design-system stylesheet, header and footer | inline | done | `0417939` |
| 2 | 2.2 | Home hero with feature chips | inline | done | `3163333` |
| 2 | 2.3 | During-your-session walkthrough rows | inline | done | `0e1604b` + `1f4952c` |
| 2 | 2.4 | Mentor band built from a published mentor | inline | done | `a6ad674` |
| 2 | 2.5 | How it works and closing call to action | inline | done | `15d60d4` |
| 2 | 2.6 | Storybook examples for the home sections | inline | done | `99d6d89` |
| 3 | 3.1 | Serve the composed home page at `/` | inline | done | `0aa0310` |
| 3 | 3.2 | Fold the duplicate initials helper into the shared one | inline | done | `74bf6c3` |
| 3 | 3.3 | Use the DevMentor star as the favicon | inline | done | `e07deff` |
| 4 | 4.1 | Update the public home integration scenario | inline | done | `8488532` |
| 4 | 4.2 | Export the E07 design screenshots | inline | done | pending |
| 4 | 4.3 | Record the E07 id in the spec backlog | inline | done | `a91b48a` |
| 4 | 4.4 | Record where the finished screens live and what the PNG export still needs | inline | done | `75db371` |
| 2 | 2.1-ds-fix | Keep the footer readable in the dark theme | inline | done | `60ad29d` |
| 4 | 4.4-review-fix | Apply the code-review findings: anchor class, concurrent reads, clamped bio | inline | done | `deac7bf` |
| 4 | 4.1-ci-fix | Fix the reversed get-attr arguments in the mentor-band scenario | inline | done | `b5c1f5d` |

Every Step runs `inline`: this harness has subagent dispatch disabled for the run, and the
eleven Steps share one evolving design (the same stylesheet, the same token vocabulary and
the same copy register), which is exactly the coupling the dispatch pattern warns about.

## Goal

Replace the scaffold placeholder at `/` with the finished homepage the prototype's s17 screen
defines, so a developer who opens the root URL reads what DevMentor sells instead of seeing an
admin-dashboard link and a health-check button.

## Scope

- `packages/ui/src/components/home/` — the homepage's presentational sections as design-system
  components (header, hero, session walkthrough, mentor band, how-it-works, closing CTA, footer)
  plus their stylesheet, unit tests and Storybook examples.
- `packages/app/src/app/page.tsx` — the thin host: reads the session for the account action,
  reads one published mentor for the band, composes the sections, owns every link target.
- `packages/app/public/developer-mentoring.png` — the hero illustration, served through
  `next/image`.
- `tests/integration/home.integration.test.ts` — the public-home scenario, updated to the new
  content and extended with a narrow-viewport pass.
- `docs/designs/e07/` — the exported design screenshots, as E01 and E02 carry theirs.
- `vitest.config.mts` — `coverage.include` entries for every new production file.
- `.ai/specs/2026-10-06-home-page.md`, `.ai/specs/backlog.md` — the owed implementation spec and
  the E07 id row.

## Non-goals

- Video calls (N01), ratings or review persistence and eligibility (N02 as narrowed by D26),
  open mentor registration (D08), freelance hiring, any CMS.
- `/mentors`, `/m/<slug>`, `(auth)/*` and the signed-in surfaces keep their current markup.
- No new HTTP route, DB entity, migration or event. No `BACKWARD_COMPATIBILITY.md` surface moves.
- No fictional mentors or reviews on a production page (see Decisions below).

## Decisions taken autonomously

The issue carries two open questions marked blocking. This is an autonomous run, so each is
settled here with the most reversible call and recorded in the spec and on the PR.

1. **Public-surface styling — compose `@devmentor/ui` design-system components, no Tailwind
   rewrite.** F1 of `.ai/specs/2026-09-04-platform-primitives.md` reads as "public pages use
   Tailwind utilities", but the shipped public pages already compose design-system components
   inside Tailwind-utility page shells: `/mentors` renders `MentorDirectory` and
   `MentorListingCard`, `/m/<slug>` renders `MentorPageView`. The design system also already
   owns the homepage's rules — `packages/ui/.storybook/Guidelines.mdx` documents "Homepage
   feature chips" (12/16px padding, 14px semibold blue, 18px decorative icons). So the sections
   live in `packages/ui/src/components/home/` with a `home.css` stylesheet imported from
   `tokens.css`, exactly as `mentor-search.css` and `mentor-reviews.css` already are, and the
   app page keeps the Tailwind-utility shell. This follows the existing precedent rather than
   superseding F1; no F1 text changes.
2. **Mentor band — a real published mentor, or no band at all.** The prototype's band features
   a fictional mentor ("Alex Laurent") with fictional reviews. Shipping invented people and
   reviews on a production page conflicts with the repository's honest-copy rule and with
   N02/D26. The band therefore renders the first published mentor from
   `mentorProfileService.listPublished(null)` — real name, real description, real stack tags,
   linking to the real `/m/<slug>` — and the whole section is omitted when no mentor is
   published or the database is unreachable. No rating or review is rendered, so N02/D26 is
   untouched and the founders' "feature a real invited mentor" option stays open with no code
   change.

Both are reversible: #1 by moving markup, #2 by deleting one section. Founder A still owns the
final call and can override either on the PR.

## Risks

- **A homepage that reads the database is a homepage that can fail.** `/` becomes
  `force-dynamic` and the mentor read is wrapped so any failure degrades to "no band" rather
  than a 500. AGENTS.md requires the app to build and boot with no database reachable; the page
  test covers the failing-read branch explicitly.
- **Per-file 100% coverage.** Every new file under `packages/ui/src/components/home/` and the
  rewritten `page.tsx` must reach 100% statements/branches/functions/lines and be added to
  `coverage.include` in the same commit. Branch count is kept near zero by having the app decide
  (labels, hrefs, whether the band renders) and the components render what they are handed.
- **A 1.7 MB hero illustration.** Served from `packages/app/public/` through `next/image`, which
  resizes and re-encodes it; the raw file is not shipped to the browser.
- **Integration suite needs Docker and a browser runtime.** Neither was available in this
  environment, so the suite ran in CI on the PR instead. That is also where the three design
  screenshots came from: the job uploads `test-results/integration/` as an artifact, which
  `gh run download` retrieves without a local browser. Resolved — Step 4.2 is done and CI
  caught a real defect in the scenario along the way (`b5c1f5d`).

## External references

None. No `--skill-url` was passed.

## Verification plan

- Per Step: targeted `npm run test:unit` for the touched files, `npm run typecheck`, `npm run lint`.
- Checkpoint 1 (after Step 2.4) and Checkpoint 2 (after Step 4.2): the targeted validation
  subset plus browser screenshots of `/` at desktop and narrow viewports, posted to the PR.
- Final gate: the full `validation.commands` list (`typecheck`, `lint`, `test`, `build`), the
  full integration suite via `om-integration-tests`, `npm run test:unit:coverage`, and the
  design-system/style pass against `Guidelines.mdx` and the confirmed design rules in AGENTS.md.

## Progress

See the Tasks table above.
