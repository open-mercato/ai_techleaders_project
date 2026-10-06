import { HOME_SECTION_IDS } from './home-links';

/** The three things a mentee does, in the order they do them. */
export const HOME_STEPS = [
  {
    title: 'Choose a mentor',
    detail: 'Read their profile and work examples to see if they can help with your problem.',
  },
  {
    title: 'Choose a time',
    detail: 'Pick 25 or 50 minutes, check the price and reserve your session.',
  },
  {
    title: 'Discuss your code',
    detail: 'Explain the problem in text. Your mentor writes up the answer and what to try next.',
  },
] as const;

/**
 * "How it works" — the three steps between landing here and having an answer.
 *
 * The numbers are decorative (`aria-hidden`) because the `<ol>` already carries the order;
 * a screen reader that announced "01" as content would say the position twice. The heading
 * carries `HOME_SECTION_IDS.howItWorks`, which is what the header and footer links target.
 */
export function HomeHowItWorks() {
  return <section className="dm-home-how dm-home-container" aria-labelledby={HOME_SECTION_IDS.howItWorks}>
    <div className="dm-home-section-heading">
      <p className="dm-home-eyebrow">How it works</p>
      <h2 className="dm-home-anchor" id={HOME_SECTION_IDS.howItWorks}>
        Book a session for your question.
      </h2>
    </div>
    <ol className="dm-home-steps">
      {HOME_STEPS.map(({ title, detail }, index) => <li key={title}>
        <span className="dm-home-step-number" aria-hidden="true">
          {String(index + 1).padStart(2, '0')}
        </span>
        <h3>{title}</h3>
        <p>{detail}</p>
      </li>)}
    </ol>
  </section>;
}
