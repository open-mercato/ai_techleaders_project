import { HOME_SECTION_IDS, type HomeAccountAction } from './home-links';

export interface HomeFooterProps {
  mentorsHref: string;
  account: HomeAccountAction;
}

/**
 * The public home page's footer: the wordmark, what DevMentor does, the same three
 * destinations as the header, and the two product facts that bound the whole page.
 *
 * The detail line is two separate spans, not one dot-separated string — the repository's
 * confirmed design rules forbid dots, middle dots and bullet dots as inline metadata
 * separators, and the spans wrap independently on a narrow screen.
 */
export function HomeFooter({ mentorsHref, account }: HomeFooterProps) {
  return <footer className="dm-home-footer">
    <div className="dm-home-footer-inner">
      <div>
        <span className="dm-home-footer-wordmark">DevMentor<span aria-hidden="true">✦</span></span>
        <p>Discuss your code with a mentor.<br />Keep the explanation for later.</p>
      </div>
      <nav aria-label="Footer navigation">
        <a href={mentorsHref}>Find a mentor</a>
        <a href={`#${HOME_SECTION_IDS.howItWorks}`}>How it works</a>
        <a href={account.href}>{account.label}</a>
      </nav>
      <div className="dm-home-footer-detail">
        <span>1:1 text mentoring</span>
        <span>Written answers and private session notes</span>
      </div>
    </div>
  </footer>;
}
