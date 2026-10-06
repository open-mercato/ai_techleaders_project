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
