# Checkpoint 1 — Steps 1.1 to 2.4

**Run at:** 2026-10-06T13:22Z
**Steps closed:** 1.1 (spec), 2.1 (stylesheet, header, footer), 2.2 (hero), 2.3 (walkthrough),
2.4 (mentor band)
**Head:** `a6ad674`

## Validation

| Check | Result |
|---|---|
| `npm run typecheck` | ✅ pass, no output |
| `npm run lint` | ✅ pass — 0 errors, 1 warning, pre-existing on `prototypes/devmentor-journey/LandingScreen.tsx:35` (`<img>` in the prototype, untouched by this run) |
| `npm run test:unit` (`packages/ui/src/components/home`) | ✅ 5 files, 22 tests passed |
| `npm run test:unit:coverage` (full) | ✅ 215 files, 2393 tests passed; 100% statements (3825/3825), branches (2120/2120), functions (1057/1057), lines (3571/3571) |

The full coverage run is the meaningful one here: the gate is per-file 100% on every entry in
`coverage.include`, and the five new entries added so far — `home-links.ts`, `HomeHeader.tsx`,
`HomeHero.tsx`, `HomeSessionWalkthrough.tsx`, `HomeMentorBand.tsx` — are inside it and clear it.

## Integration tests

Not run at this checkpoint. Nothing these five Steps produced is reachable from a URL yet:
`packages/app/src/app/page.tsx` still serves the placeholder and is rewritten in Step 3.1. The
public-home scenario is updated in Step 4.1 and the suite runs at the final gate.

## Browser checks and screenshots

**Skipped, with reason.** The sections exist as design-system components but no route renders
them yet, so a browser pass against `/` would photograph the placeholder this run is replacing.
Storybook examples land in Step 2.6 and the composed page in Step 3.1; screenshots are captured
at Checkpoint 2 (after Step 4.2) against the real page at desktop and 380px widths, which is
also what `docs/designs/e07/` needs.

## What the five Steps actually established

- The two blocking open questions on #85 are settled in writing, in
  `.ai/specs/2026-10-06-home-page.md`, with the evidence for each and its reversal cost.
- Seven sections' worth of design now exists in `@devmentor/ui` with one stylesheet ported from
  the reviewed prototype, every literal colour replaced by a design token, and the three
  responsive breakpoints the prototype carried (1000px, 760px, 380px).
- Two copy departures from the prototype are deliberate and tested, not drift: the example
  conversation names roles ("You", "Your mentor") instead of a fictional mentor, and the band's
  lead-in points at times and prices instead of "reviews from other developers", which this
  product does not have.
- No client JavaScript: every action is an `<a>`, every in-page jump a real `#id` anchor.

## Risks still open

- The page itself is unwritten, so the session read, the degrade-to-no-band path and the
  `next/image` hero are all unproven until Step 3.1.
- The integration suite needs Docker and a browser runtime; availability in this environment is
  unverified and is checked at Step 4.1.
