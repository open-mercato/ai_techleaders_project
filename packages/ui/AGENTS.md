# packages/ui — `@devmentor/ui`

shadcn-ui primitives, Tailwind design tokens and the backend panel layer. Everything here is
presentational: no core or db imports, and no `next` imports.

## Backend layer (`packages/ui/src/backend/`)

- `api/apiCall.ts` is the only sanctioned `fetch()` call site. Client pages use
  `apiCall`/`apiCallOrThrow`. It declares its own envelope type, matching core's.
- Forms use `forms/CrudForm.tsx` and lists use `tables/DataTable.tsx`. Loading, error and
  empty states use `feedback/{LoadingMessage,ErrorMessage,EmptyState}.tsx`.
- Mutations go through `apiCall` or `CrudForm`, never a native HTML form. A form post
  cannot set the CSRF header and gets a 403.
- `shell/AppShell.tsx` wraps the signed-in surfaces. Its `nav` is a `ReactNode` slot
  because ui cannot render `next/link`.

## Where a new component goes

1. A shadcn primitive goes in `packages/ui/src/components/ui/`, added with
   `npx shadcn@latest add <c>` run in `packages/ui` (`components.json` is committed).
   Never hand-write one.
2. A generic, concept-agnostic panel pattern goes in `packages/ui/src/backend/<category>/`.
3. A component tied to one concept's domain shape goes in
   `packages/ui/src/components/<concept>/`, named after the concept folder in db/core.
4. A component used by exactly one page stays next to that `page.tsx` until a second
   consumer appears.

## Design-system rules confirmed by the user

Read `packages/ui/.storybook/Guidelines.mdx` before composing screens.

- Form footer actions align right, with Cancel/secondary before the primary submit in DOM
  and visual order, including when they wrap on mobile. Authentication actions span the
  field width, provider alternatives use neutral styling, and back navigation is visually
  separate.
- Long prose may use 16px/28px. Controls keep the compact DS scale.
- Present short comparable facts (a session length, a price range) as separate neutral,
  noninteractive chips. Keep units and currency explicit and let chips wrap on mobile.
- Homepage feature chips use generous padding, semibold blue labels and decorative icons.
  Keep that emphasis distinct from neutral metadata and semantic statuses.
- Write visible copy in direct, specific language, without generic promises or theatrical
  slogans. Keep product facts and useful validation/recovery instructions. Keep the current
  UI language unless asked to change it.
- Never use dots, middle dots or bullets as inline metadata separators. Use spacing, new
  lines or chips instead. Normal sentence punctuation is fine.
- The DevMentor wordmark uses bundled DM Mono, and ordinary UI text uses Inter. The blue
  four-point star is the favicon. Technology chips keep text labels alongside decorative
  icons.
- Mentor ratings and reviews are presentational DS components. Persistence and eligibility
  belong to the backend.

## Testing and catalogue

- Client components are tested with `@testing-library/react` under jsdom, opted into per
  file with `// @vitest-environment jsdom` on line 1. `node` stays the default.
- `npm run storybook` / `npm run build-storybook` build the prototype, then serve or build
  the catalogue. `npm run typecheck:storybook` checks the catalogue.
