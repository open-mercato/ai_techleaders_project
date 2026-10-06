import { ArrowRight, Clock3, FileText, MessageSquare } from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';

export interface HomeHeroProps {
  /** The mentor catalogue, where the primary call to action goes. */
  mentorsHref: string;
  /**
   * The illustration, passed in rather than referenced by path.
   *
   * `@devmentor/ui` must not import `next`, so it cannot render `next/image` — and the
   * source file is 1.7 MB, which is exactly the case `next/image` exists for. The host
   * supplies the optimized element, the same way `AppShell` takes its `nav` as a slot.
   */
  illustration: ReactNode;
}

/** The three facts that bound every DevMentor session, as separate chips (R03, R14). */
export const HOME_SESSION_FACTS = [
  { label: '1:1 text sessions', Icon: MessageSquare },
  { label: '25 or 50 minutes', Icon: Clock3 },
  { label: 'Written answer included', Icon: FileText },
] as const;

/**
 * The home page's hero: what DevMentor is, what a session is, and one action.
 *
 * The three facts are separate neutral chips rather than one sentence, because that is how
 * the design system says short comparable facts are presented, and because a visitor
 * deciding whether this product fits is comparing exactly these three things. They carry
 * the homepage feature-chip emphasis from `Guidelines.mdx` — 12/16px padding, 14px semibold
 * `--dm-action-primary-label`, 18px decorative icons — which is reserved for this page and
 * is why the chips are not the neutral metadata chips used elsewhere.
 *
 * One call to action, not two: the account action already sits in the header, and the hero's
 * job is the mentee funnel D21 and D16 depend on.
 */
export function HomeHero({ mentorsHref, illustration }: HomeHeroProps) {
  return <section className="dm-home-hero" aria-labelledby="home-hero-title">
    <div className="dm-home-container">
      <p className="dm-home-eyebrow">Developer mentoring</p>
      <h1 id="home-hero-title">Work through your code<br /><span>with a mentor.</span></h1>
      <p className="dm-home-lead">
        Discuss a problem in your code with another developer.
        <br className="dm-home-wide-break" />
        {' '}Your mentor writes up the answer so you can use it later.
      </p>
      <div className="dm-home-hero-actions">
        <Button asChild>
          <a href={mentorsHref}>Find your mentor<ArrowRight aria-hidden="true" focusable="false" /></a>
        </Button>
      </div>
      <div className="dm-fact-chips dm-home-hero-facts" role="group" aria-label="Session format">
        {HOME_SESSION_FACTS.map(({ label, Icon }) => <Badge key={label} variant="outline">
          <Icon aria-hidden="true" focusable="false" />{label}
        </Badge>)}
      </div>
      <div className="dm-home-hero-art">{illustration}</div>
    </div>
  </section>;
}
