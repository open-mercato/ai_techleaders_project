import { ArrowRight } from 'lucide-react';
import { Button } from '../ui/button';
import type { HomeAccountAction } from './home-links';

export interface HomeClosingCtaProps {
  mentorsHref: string;
  /**
   * The account action in its long form — "Already have an account? Sign in" signed out,
   * "Open my workspace" signed in. The header carries the short form of the same decision;
   * both are computed by the host, which is the only place that can read a session.
   */
  account: HomeAccountAction;
}

/**
 * The closing call to action: the same two destinations the header offers, for a visitor who
 * read the whole page and scrolled past the header long ago.
 *
 * The secondary action keeps neutral styling and sits after the primary one, which is the
 * order the design system fixes for a pair of actions, and it stays beside the primary
 * rather than below it so the two wrap together on a narrow screen.
 */
export function HomeClosingCta({ mentorsHref, account }: HomeClosingCtaProps) {
  return <section className="dm-home-closing" aria-labelledby="home-closing-title">
    <div className="dm-home-container">
      <p className="dm-home-eyebrow">Get help with your code</p>
      <h2 id="home-closing-title">Find a mentor for the problem<br />you are working on.</h2>
      <div className="dm-home-closing-actions">
        <Button asChild>
          <a href={mentorsHref}>Find your mentor<ArrowRight aria-hidden="true" focusable="false" /></a>
        </Button>
        <Button asChild intent="neutral" appearance="stroke">
          <a href={account.href}>{account.label}</a>
        </Button>
      </div>
    </div>
  </section>;
}
