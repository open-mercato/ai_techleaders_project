/**
 * The first letter of the first two words of a display name, upper-cased.
 *
 * Every avatar in the product is decorative — the name is always next to it — so this need
 * not be clever about particles, hyphens or scripts without case. It lives in `@devmentor/ui`
 * beside `priceLabel` because it is a presentation detail of the avatar, and because the two
 * places that need it (the public mentor list and the home page's mentor band) would
 * otherwise each keep their own copy and drift.
 *
 * A name with no word characters — whitespace only — yields `''`, and the avatar renders
 * empty rather than throwing. The display name is required and non-empty everywhere it is
 * read, so that is a guard, not a case the product produces.
 */
export function initialsFor(displayName: string): string {
  return displayName
    .split(/\s+/)
    .filter((part) => part.length > 0)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('');
}
