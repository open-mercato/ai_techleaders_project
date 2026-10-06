# E07 — Public home page

The finished screens for [#85](https://github.com/open-mercato/ai_techleaders_project/issues/85).
`e01/` and `e02/` carry exported PNGs; **this folder does not yet, and that is an open item**
rather than an omission — see "What is owed" below.

## Where the finished design lives

The home page is implemented, not mocked, so the design authority is now the running page and
the component catalogue rather than a prototype screen:

| State | Where to see it |
|---|---|
| Signed out, with a published mentor | Storybook → **Product/Home page → Signed out** |
| Signed in | Storybook → **Product/Home page → Signed in** |
| No published mentor (the seeded default, and the no-database state) | Storybook → **Product/Home page → Without a published mentor** |
| Phone width | Storybook → **Product/Home page → Narrow** |
| The real page | `npm run dev`, then `/` |

```bash
npm run storybook          # the catalogue, including the four states above
npm run dev                # the real page at http://localhost:3000/
```

Source: `packages/ui/src/components/home/` (seven sections plus `home.css`) composed by
`packages/app/src/app/page.tsx`. The reviewed origin is prototype screen s17
(`prototypes/devmentor-journey/LandingScreen.tsx`); the two deliberate departures from it — the
example conversation names roles instead of a fictional mentor, and the band features a real
published mentor with no rating — are recorded in `.ai/specs/2026-10-06-home-page.md`.

## What is owed

Exported PNGs of the four states above, named as `e01/` and `e02/` name theirs
(`01-home-desktop.png`, `02-home-narrow.png`, `03-home-mentor-band.png`,
`04-home-signed-in.png`), embedded in #85.

They were not produced by the run that implemented the page: that environment had no browser —
`agent-browser`'s bundled Chrome and the cached Playwright Chromium both fail to start with
`libnspr4.so: cannot open shared object file`, and installing the system libraries needs root.
Docker was unavailable too, so the integration suite that would otherwise have captured
`home.png`, `home-narrow.png` and `home-mentor-band.png` into `test-results/integration/` could
not run either.

Anyone on a machine with a browser can finish this in one pass:

```bash
npm run test:browser:install:ci   # once, needs root for the system libraries
npm run test:integration          # writes the three screenshots to test-results/integration/
```

Then copy them here under the names above. The integration scenario
(`tests/integration/home.integration.test.ts`) already captures all three, including the 380px
pass, so the export is a copy rather than new work.
