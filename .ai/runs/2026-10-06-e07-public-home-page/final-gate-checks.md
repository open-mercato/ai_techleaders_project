# Final gate — E07 public home page

**Run at:** 2026-10-06T13:40–13:44Z
**Head:** `60ad29d`
**Steps done:** 13 of 14. Step 4.2 (export the design screenshots) is blocked by this
environment; see "Blocked" below.

## The configured validation gate

`validation.commands` from `.ai/agentic.config.json`, in order, all from this worktree:

| Command | Result |
|---|---|
| `npm run typecheck` | ✅ pass, no output |
| `npm run lint` | ✅ 0 errors; 1 warning, pre-existing on `prototypes/devmentor-journey/LandingScreen.tsx:35` and untouched by this run |
| `npm run test` (`test:unit`) | ✅ 215 files, 2416 tests passed |
| `npm run build` | ✅ compiled successfully; `/` is reported `ƒ` (dynamic), and the build ran with **no database reachable** — the acceptance criterion AGENTS.md sets |

Beyond the configured list, because this change touches the coverage gate, the catalogue and
the prototype:

| Command | Result |
|---|---|
| `npm run test:unit:coverage` | ✅ 100% statements (3853/3853), branches (2126/2126), functions (1065/1065), lines (3599/3599) — per-file, over every `coverage.include` entry including the eleven added by this run |
| `npm run build-storybook` | ✅ build completed, with the four new `Product/Home page` stories |
| `npm run typecheck:storybook` | ✅ pass |
| `npm run typecheck:prototype` | ✅ pass |
| `npm run test:prototype` | ✅ pass, 100% coverage — the prototype's own gate, unaffected |

## Integration suite — not run, and why

`npm run test:integration` fails before the first scenario:

```
Error: Could not find a working container runtime strategy
```

The suite provisions its own PostgreSQL through Testcontainers, so no Docker means no suite.
A browser is missing too (see Blocked), so there was no second route to the same evidence.

**It runs in CI instead.** `.github/workflows/ci.yml` triggers on `pull_request` with no
`types:` filter and no draft exclusion, so its `integration` job runs on PR #86 as a draft. The
scenario this run rewrote (`tests/integration/home.integration.test.ts`) is therefore exercised
there, including its 380px pass and its mentor-band state. CI was pending when this gate was
recorded; `om-auto-review-pr` owns the bounded follow-up.

## Design-system and style pass

Checked against `packages/ui/.storybook/Guidelines.mdx` and the confirmed design rules in
AGENTS.md. **It found one real defect, fixed as Step `2.1-ds-fix` (`60ad29d`):**

- The footer's secondary text and rule used `--dm-bg-soft-200` and `--dm-bg-sub-300`, which
  `.dark` overrides to `#333333` and `#5c5c5c`, while the surface itself does not change —
  `.dark` leaves `--dm-static-static-black` at `#171717`. In the dark theme that text rendered
  at roughly 1.6:1. Replaced by two fixed pairs scoped to the footer and measured against
  `#171717` (9.3:1 for the text), with a comment on why a theme-reactive token is wrong on a
  static surface.

Everything else conformed as written:

- **Homepage feature chips** — 12/16px padding, 14px semibold `--dm-action-primary-label`, 18px
  decorative icons, 12px gap, wrapping. The blue emphasis appears nowhere else on the page.
- **No dot separators** — no `·`, `•` or standalone period joins any inline facts; the footer
  detail line and the hero chips are separate elements, and two unit tests assert it.
- **Typography** — DM Mono (`--dm-font-mono`) for both wordmarks, the step numbers, the code
  samples and the eyebrows; Inter (`--dm-font-family`) for everything else.
- **Touch targets and reading width** — every action is at least 44px tall; the hero lead is
  capped at 65ch, the feature copy at 48ch, the step copy at 38ch.
- **Icons** — every icon is `aria-hidden="true"` and `focusable="false"`; no action is
  icon-only.
- **Copy register** — sentence case, concrete verbs, no slogan, no timing promise (R14), no
  mention of a call (N01/R03), and no rating or review anywhere (N02/D26). Each of those four
  absences is asserted by a unit test, and three again by the integration scenario.
- **Section rhythm** — 64 to 128px between major sections, above the 48–64px Guidelines floor.
  This is the reviewed prototype's own spacing for a full-bleed marketing page, deliberately
  more generous than the product-panel scale the guideline describes.
- **Contrast, other surfaces** — `--dm-action-primary-fill` (`#335cff`, theme-invariant) under
  static white for the band avatar is 4.6:1 at 28px bold; `--dm-action-primary-label` is
  overridden in `.dark` to `#4d82ff`, so the chip and link blues stay legible in both themes.
- **No motion added**, so nothing to reconcile with a reduced-motion preference.

## Blocked

**Step 4.2 — export the design screenshots to `docs/designs/e07/`.** There is no usable browser
in this environment: `agent-browser`'s bundled Chrome and both cached Playwright Chromium builds
fail identically with

```
error while loading shared libraries: libnspr4.so: cannot open shared object file
```

and installing the system libraries needs root (`npm run test:browser:install:ci`). The
Playwright MCP browser is denied in this session's permission mode. So no screenshot of the real
page could be taken, which also means the narrow-viewport layout and the dark theme are
**reasoned about and asserted in code, not seen**.

What was done instead, and what is still owed, is recorded in `docs/designs/e07/README.md`: the
four Storybook states, the route, and the two commands that produce the PNGs on a machine with a
browser. The integration scenario already captures all three images, so the export is a copy.

Verification that *was* possible without a browser: the production server was started
(`npm run start`, no database) and `/` was fetched and parsed. It answered 200 with the new
title, the `h1`, the three fact chips, the `home-how-it-works` anchor, the `/mentors` and
`/sign-in` links, the closing and footer copy, and **none** of the placeholder's strings;
`id="home-mentor"` was correctly absent with no database; `/favicon.ico`, `/icon.svg`,
`/developer-mentoring.webp` and the `next/image` derivative all answered 200, the last one
27 kB for the 640px slot.
