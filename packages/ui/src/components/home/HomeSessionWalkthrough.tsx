import { ArrowRight, Check, CodeXml, FileText, LockKeyhole, MessageSquare } from 'lucide-react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card } from '../ui/card';

export interface HomeSessionWalkthroughProps {
  /** The mentor catalogue, where the section's action goes. */
  mentorsHref: string;
}

const EXAMPLE_RESULT_TYPE = `type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };`;

/**
 * "During your session" — the two rows that show what a DevMentor session actually is.
 *
 * The first row is the session itself: a text conversation about the visitor's own code
 * (R03 — sessions are text, and this is the page's only chance to say so before someone
 * books expecting a call). The second is what they keep afterwards: the written answer, and
 * the private note they approve (D20).
 *
 * **The example conversation names roles, not people.** The reviewed prototype casts a
 * fictional mentor ("Alex Laurent") and a fictional mentee; on a production page a made-up
 * mentor reads as a claim that this mentor exists and is bookable, which the repository's
 * honest-copy rule does not allow. "You" and "Your mentor" carry the same design and put
 * the visitor in the conversation, so the departure costs nothing.
 */
export function HomeSessionWalkthrough({ mentorsHref }: HomeSessionWalkthroughProps) {
  return <section className="dm-home-help dm-home-container" aria-labelledby="home-help-title">
    <div className="dm-home-section-heading">
      <p className="dm-home-eyebrow">During your session</p>
      <h2 id="home-help-title">Talk through the part<br />you are stuck on.</h2>
    </div>

    <div className="dm-home-feature-row">
      <div className="dm-home-feature-copy">
        <p className="dm-home-eyebrow">Bring your code</p>
        <h3>Understand what is happening<br />and what to change.</h3>
        <p>
          You might have a type error you cannot explain, an API that feels too complicated
          or a React component that keeps growing. Share the example with your mentor.
        </p>
        <ul className="dm-home-check-list">
          <li><Check aria-hidden="true" focusable="false" />Work on your own code example</li>
          <li><Check aria-hidden="true" focusable="false" />Ask why a change works and what to try next</li>
          <li><Check aria-hidden="true" focusable="false" />Choose the session length and ask for the pace you need</li>
        </ul>
        <Button asChild>
          <a href={mentorsHref}>See mentor profiles<ArrowRight aria-hidden="true" focusable="false" /></a>
        </Button>
      </div>

      <div className="dm-home-chat-scene">
        <span className="dm-home-scene-caption">
          <MessageSquare aria-hidden="true" focusable="false" />An example text session
        </span>
        <Card className="dm-home-conversation" role="region" aria-label="Example mentoring conversation">
          <header>
            <span className="dm-home-avatar" aria-hidden="true">M</span>
            <div><strong>Your mentor</strong><span>TypeScript mentor</span></div>
            <Badge variant="outline">Text session</Badge>
          </header>
          <div className="dm-home-message">
            <span>You</span>
            <p>My API returns data or an error. Why do callers keep checking both?</p>
          </div>
          <div className="dm-home-message dm-home-message-answer">
            <span>Your mentor</span>
            <p>
              Add an <code>ok</code> field to distinguish success from failure. TypeScript can
              then narrow the result when you check that field.
            </p>
            <pre role="region" tabIndex={0} aria-label="Example TypeScript result type">
              <code>{EXAMPLE_RESULT_TYPE}</code>
            </pre>
          </div>
        </Card>
        <span className="dm-home-scene-note">
          Start with your own example.<ArrowRight aria-hidden="true" focusable="false" />
        </span>
      </div>
    </div>

    <div className="dm-home-feature-row dm-home-feature-reverse">
      <div className="dm-home-answer-scene" role="region" aria-label="Example written answer">
        <div className="dm-home-answer-sheet">
          <div className="dm-home-answer-label">
            <FileText aria-hidden="true" focusable="false" /><span>Your written answer</span>
          </div>
          <h3>A clearer result type<br />at the API boundary</h3>
          <p>
            One signal tells the caller what happened. Keep the success data and the error in
            separate branches.
          </p>
          <div className="dm-home-code-line">
            <CodeXml aria-hidden="true" focusable="false" /><code>{'if (result.ok) { ... }'}</code>
          </div>
          <div className="dm-home-answer-next">
            <span>Your next step</span>
            <p>Try it in one endpoint.<br />Test the success and error paths.</p>
          </div>
        </div>
        <div className="dm-home-private-stamp">
          <LockKeyhole aria-hidden="true" focusable="false" />
          <div>
            <strong>Your note stays private</strong>
            <span>Read it, request any changes and approve it.</span>
          </div>
        </div>
      </div>

      <div className="dm-home-feature-copy">
        <p className="dm-home-eyebrow">After your session</p>
        <h3>Return to the explanation<br />when you need it.</h3>
        <p>
          Your mentor writes up the answer, including the reasoning and code you discussed.
          You can refer to it while making the change.
        </p>
        <ul className="dm-home-check-list">
          <li><Check aria-hidden="true" focusable="false" />A written explanation with code examples</li>
          <li><Check aria-hidden="true" focusable="false" />A private note of the decisions you reached</li>
          <li><Check aria-hidden="true" focusable="false" />A chance to request changes before approving the note</li>
        </ul>
        <p className="dm-home-quiet-note">Approving your note keeps it private.</p>
      </div>
    </div>
  </section>;
}
