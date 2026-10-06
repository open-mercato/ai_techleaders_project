# Notify — 2026-10-06-e07-public-home-page

> Append-only log. Every entry is UTC-timestamped. Never rewrite prior entries.

## 2026-10-06T13:08:02Z — run started
- Brief: fix GitHub issue #85 (E07 — Public home page): replace the scaffold placeholder at `/`
  with the finished homepage from prototype screen s17.
- External skill URLs: none.
- Mode: spec-implementation run (epic, UI + spec + tests across two packages).

## 2026-10-06T13:08:02Z — decision: public-surface styling
- The homepage sections ship as `@devmentor/ui` design-system components with a `home.css`
  stylesheet imported from `tokens.css`, composed by a thin Tailwind-utility page shell.
- Why: the shipped public pages already compose design-system components (`/mentors` →
  `MentorDirectory`, `/m/<slug>` → `MentorPageView`), and `Guidelines.mdx` already owns the
  homepage feature-chip rules. This follows precedent instead of superseding F1.

## 2026-10-06T13:08:02Z — decision: mentor band content
- The band renders the first published mentor from `mentorProfileService.listPublished(null)`
  and is omitted entirely when none is published or the database is unreachable. No ratings.
- Why: shipping the prototype's fictional mentor and reviews on production conflicts with the
  honest-copy rule and brushes N02/D26. Founder A keeps the final call; reversible by deleting
  one section.

## 2026-10-06T13:09Z — draft PR opened and claimed
- PR #86 (https://github.com/open-mercato/ai_techleaders_project/pull/86), draft, `Status: in-progress`.
- Three-signal lock applied: assignee `pat-lewczuk`, `in-progress` label, claim comment.

## 2026-10-06T13:22Z — checkpoint 1 (Steps 1.1 to 2.4)
- typecheck, lint and the full unit suite with coverage all green; 100% per-file on
  3825 statements / 2120 branches / 1057 functions / 1057 lines.
- Details in `checkpoint-1-checks.md`.

## 2026-10-06T13:22Z — UI pass skipped at checkpoint 1, with reason
- No route renders the new sections yet (`page.tsx` is rewritten in Step 3.1), so a browser
  pass against `/` would only photograph the placeholder being replaced. Screenshots move to
  checkpoint 2, where they also serve `docs/designs/e07/`.

## 2026-10-06T13:22Z — decision: two deliberate copy departures from prototype s17
- The example conversation names roles ("You", "Your mentor") instead of the prototype's
  fictional mentor and mentee; the mentor band's lead-in points at times and prices instead of
  "reviews from other developers", which this product does not have (N02/D26).
- Why: both prototype strings are honest only behind the prototype's on-screen "fictional"
  label, which production cannot carry. Each departure is asserted by a unit test so it cannot
  drift back.
