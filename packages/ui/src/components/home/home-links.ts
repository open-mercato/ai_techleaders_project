/**
 * The link contract between the home page's sections and its host.
 *
 * Two things are shared across the seven sections and nothing else is: the ids the header
 * and footer anchors jump to, and the shape of the one action whose label and destination
 * depend on the visitor's session. Both live here so a section never guesses an id the
 * section below it owns, and so the host — `packages/app/src/app/page.tsx` — remains the
 * only place that knows a DevMentor route.
 */

/**
 * Anchor targets for the in-page navigation. The header links to both; the footer links to
 * `howItWorks`. The headings carrying these ids own their own `scroll-margin-top` so a jump
 * does not land underneath the sticky header.
 */
export const HOME_SECTION_IDS = {
  howItWorks: 'home-how-it-works',
  mentor: 'home-mentor',
} as const;

/**
 * The auth-aware account action, decided by the host and rendered verbatim.
 *
 * Signed out it is "Sign in" → `/sign-in`; signed in it is "My workspace" →
 * `homeFor(roles)`. The decision stays in the app because `@devmentor/ui` cannot read a
 * cookie, and keeping it there is also what leaves these components branch-free.
 */
export interface HomeAccountAction {
  label: string;
  href: string;
}
