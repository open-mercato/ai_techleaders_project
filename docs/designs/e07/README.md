# E07 — Public home page

The finished screens for [#85](https://github.com/open-mercato/ai_techleaders_project/issues/85),
as `e01/` and `e02/` carry theirs.

| File | What it shows |
|---|---|
| `01-home-desktop.png` | The whole page at 1280px, signed out, with no published mentor — the state a fresh install is in, and the state the page falls back to when the database is unreachable. |
| `02-home-narrow.png` | The same page at 380px: the section links leave the header, the fact chips stack, the feature rows become one column with the copy above the illustration, and the three steps put their number beside the text. |
| `03-home-mentor-band.png` | The page with one published mentor, so the "See who you will work with." band is present — a real name, their own description, their stack chips, and a link to their real `/m/<slug>` page. No rating or review count. |

## Where they came from

Not hand-captured: these are the artifacts the integration suite produces, so they cannot drift
from what the tests assert. `tests/integration/home.integration.test.ts` captures all three
while it exercises the page, and the CI job uploads `test-results/integration/` as
`integration-evidence-<run-id>`. These three came from the run on commit `b5c1f5d` of PR #86,
in which all five checks passed.

To refresh them after a change:

```bash
npm run test:browser:install:ci   # once, needs root for the system libraries
npm run test:integration          # writes home.png, home-narrow.png, home-mentor-band.png
cp test-results/integration/home.png              docs/designs/e07/01-home-desktop.png
cp test-results/integration/home-narrow.png       docs/designs/e07/02-home-narrow.png
cp test-results/integration/home-mentor-band.png  docs/designs/e07/03-home-mentor-band.png
```

Or download them from a CI run without a local browser at all:
`gh run download <run-id> -n integration-evidence-<run-id>`.

## Not captured here

- **Signed in.** The account action becomes "My workspace" → `homeFor(roles)` in the header, the
  footer and the closing pair; nothing else on the page changes. It lives in Storybook as
  **Product/Home page → Signed in**, and both branches are covered by
  `packages/app/src/app/page.test.tsx`.
- **The dark theme.** The tokens carry it, and the one place it needed fixing — the footer, which
  is static black in both themes — is fixed and commented in `home.css`. Nobody has looked at
  the dark page in a browser; that is part of the manual-QA pass on #86.

## Source

`packages/ui/src/components/home/` holds the seven sections and `home.css`;
`packages/app/src/app/page.tsx` composes them and owns every destination. The reviewed origin is
prototype screen s17 (`prototypes/devmentor-journey/LandingScreen.tsx`), and the two deliberate
departures from it — the example conversation names roles instead of a fictional mentor, and the
band features a real published mentor with no rating — are argued in
`.ai/specs/2026-10-06-home-page.md`.

```bash
npm run storybook   # Product/Home page: signed out, signed in, no mentor, narrow
npm run dev         # the real page at http://localhost:3000/
```
