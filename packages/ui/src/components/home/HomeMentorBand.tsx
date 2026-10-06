import { ArrowRight } from 'lucide-react';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { TechnologyChips } from '../mentors/TechnologyChips';
import { HOME_SECTION_IDS } from './home-links';

export interface HomeMentorBandMentor {
  name: string;
  /** Decorative initials for the avatar; the name carries the meaning. */
  initials: string;
  /** The mentor's own description of what they help with (R04 — one plain description). */
  bio: string;
  stacks: string[];
  profileHref: string;
}

export interface HomeMentorBandProps {
  mentor: HomeMentorBandMentor;
}

/**
 * "Your mentor" — one published mentor, on the home page.
 *
 * **Everyone shown here is real.** The reviewed prototype features a fictional mentor with
 * fictional reviews and labels them fictional on screen; production has no honest way to
 * carry that label, so the host passes a mentor from the same published, bookable set
 * `/mentors` shows, and omits this section entirely when there is none. No rating and no
 * review count appears, which is what keeps N02 — narrowed by D26 to presentational
 * design-system components — untouched by this page.
 *
 * Deliberately **not** `MentorListingCard`: that card is a row in a list of mentors a mentee
 * is comparing, so it carries both prices and the next available time. This one introduces
 * the idea of a mentor to someone who has not decided to browse yet, so it carries the
 * description and one action — opening the real profile, where the prices and times live.
 */
export function HomeMentorBand({ mentor }: HomeMentorBandProps) {
  return <section className="dm-home-mentor-band" aria-labelledby={HOME_SECTION_IDS.mentor}>
    <div className="dm-home-container">
      <div className="dm-home-section-heading">
        <p className="dm-home-eyebrow">Your mentor</p>
        <h2 className="dm-home-anchor" id={HOME_SECTION_IDS.mentor}>See who you will work with.</h2>
        <p>
          Read their own description of the problems they help with,
          <br className="dm-home-wide-break" />
          {' '}then open their page for their times and prices.
        </p>
      </div>
      <Card className="dm-home-mentor-card">
        <div className="dm-home-mentor-identity">
          <span className="dm-home-mentor-avatar" aria-hidden="true">{mentor.initials}</span>
          <div>
            <p className="dm-home-eyebrow">Published mentor</p>
            <h3>{mentor.name}</h3>
            <TechnologyChips stacks={mentor.stacks} />
          </div>
        </div>
        <div className="dm-home-mentor-details">
          <p>{mentor.bio}</p>
          <Button asChild>
            <a href={mentor.profileHref}>
              Meet {mentor.name}<ArrowRight aria-hidden="true" focusable="false" />
            </a>
          </Button>
        </div>
      </Card>
    </div>
  </section>;
}
