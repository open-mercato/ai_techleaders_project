import { ArrowRight } from 'lucide-react';
import { Button } from '../ui/button';
import { HOME_SECTION_IDS, type HomeAccountAction } from './home-links';

export interface HomeHeaderProps {
  /** Where the wordmark points. The home page passes `/`. */
  homeHref: string;
  /** The mentor catalogue — the destination of every "Find your mentor" action. */
  mentorsHref: string;
  account: HomeAccountAction;
  /**
   * Whether the page renders the mentor band. The band is data-driven and omitted when no
   * mentor is published, so "Meet a mentor" is only offered when its anchor exists.
   */
  showMentorLink: boolean;
}

/**
 * The public home page's header: wordmark, two in-page section links, the account action
 * and the primary call to action.
 *
 * The two section links are real `#id` anchors rather than the prototype's scroll handler,
 * which is what keeps the whole page a Server Component with no client JavaScript. They are
 * hidden below 1000px, where the four actions no longer fit beside the wordmark and the
 * sections are a short scroll away anyway.
 *
 * Deliberately home-page-scoped rather than a shared `PublicShell`: `/mentors` and
 * `/m/<slug>` ship their own chrome today, and promoting this one is a refactor to make
 * when the second public page adopts it, not before.
 */
export function HomeHeader({ homeHref, mentorsHref, account, showMentorLink }: HomeHeaderProps) {
  return <header className="dm-home-header">
    <a className="dm-home-wordmark" href={homeHref}>DevMentor<span aria-hidden="true">✦</span></a>
    <nav aria-label="Main navigation">
      <Button asChild intent="neutral" appearance="ghost" className="dm-home-section-link">
        <a href={`#${HOME_SECTION_IDS.howItWorks}`}>How it works</a>
      </Button>
      {showMentorLink && <Button asChild intent="neutral" appearance="ghost" className="dm-home-section-link">
        <a href={`#${HOME_SECTION_IDS.mentor}`}>Meet a mentor</a>
      </Button>}
      <Button asChild intent="neutral" appearance="ghost">
        <a href={account.href}>{account.label}</a>
      </Button>
      <Button asChild>
        <a href={mentorsHref}>Find your mentor<ArrowRight aria-hidden="true" focusable="false" /></a>
      </Button>
    </nav>
  </header>;
}
