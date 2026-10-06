import { resolve } from 'node:path';
import { afterEach, describe, expect, inject, it } from 'vitest';
import {
  captureBrowserFailure,
  closeAgentBrowser,
  integrationArtifactsDirectory,
  runAgentBrowser,
} from './agent-browser';
import { expectAbsent } from './assertions';
import { clickNamed } from './browser-actions';
import { resetPublishedMentorProfile, seedOfferReadyMentor } from './fixtures/mentor';

/**
 * E07 (#85): the public home page.
 *
 * Two states, because the band is data-driven and both states ship: the seeded database has
 * no published mentor, so the default run proves the page stands up without the band, and
 * the second scenario publishes one and proves the band appears and points at the real
 * profile. The narrow-viewport pass is part of the same first scenario rather than a third
 * browser session — it is the same page, resized.
 */
describe('TC-HOME-001 public home page', () => {
  const databaseUrl = inject('integrationDatabaseUrl');

  it('explains what a session is and routes into the app', async () => {
    const baseUrl = inject('integrationBaseUrl');
    const session = inject('homeBrowserSession');

    try {
      // Own the "no published mentor" state rather than trusting every earlier file to
      // have cleaned up after itself.
      await resetPublishedMentorProfile(databaseUrl);
      await runAgentBrowser(session, 'open', `${baseUrl}/`);
      await runAgentBrowser(session, 'wait', '--text', 'Work through your code');
      const snapshot = await runAgentBrowser(session, 'snapshot');

      // The headline wraps on a <br>, so the accessible name is matched loosely rather than
      // asserted character for character.
      expect(snapshot).toMatch(/heading "Work through your code/);
      // The three facts that bound a session, as separate chips (R03, R14).
      expect(snapshot).toContain('1:1 text sessions');
      expect(snapshot).toContain('25 or 50 minutes');
      expect(snapshot).toContain('Written answer included');
      // The way in, and the way back to an existing account.
      expect(snapshot).toContain('link "Find your mentor"');
      expect(snapshot).toContain('link "Sign in"');
      expect(snapshot).toContain('heading "Book a session for your question."');

      // The placeholder's developer plumbing is gone, and the product's own non-goals hold.
      // Asserted with a positive control, so a blank page cannot pass as an absence.
      const control = [{ role: 'heading', text: /Work through your code/ }];
      expectAbsent(
        snapshot,
        { text: /Open the admin dashboard|Health check|Grow faster with the right mentor/ },
        { tree: 'the public home page', provenBy: control },
      );
      expectAbsent(
        snapshot,
        { text: /rating|review|out of 5/i },
        { tree: 'the public home page', provenBy: control },
      );
      expectAbsent(
        snapshot,
        { text: /\b(video|audio call|become a mentor)\b/i },
        { tree: 'the public home page', provenBy: control },
      );
      // No published mentor in the seeded database, so the band is omitted rather than
      // filled with a placeholder person.
      expectAbsent(
        snapshot,
        { role: 'heading', text: 'See who you will work with.' },
        { tree: 'the public home page', provenBy: control },
      );
      // ...and the header does not offer a jump to the section that is not there.
      expectAbsent(
        snapshot,
        { role: 'link', text: 'Meet a mentor' },
        { tree: 'the public home page', provenBy: control },
      );

      await runAgentBrowser(
        session,
        'screenshot',
        resolve(integrationArtifactsDirectory, 'home.png'),
        '--full',
      );

      // The narrow viewport is part of the state matrix SDLC.md requires of a UI change.
      await runAgentBrowser(session, 'set', 'viewport', '380', '900');
      await runAgentBrowser(session, 'reload');
      await runAgentBrowser(session, 'wait', '--text', 'Work through your code');
      const overflow = await runAgentBrowser(
        session,
        'eval',
        'document.documentElement.scrollWidth - document.documentElement.clientWidth',
      );
      expect(Number(overflow.match(/-?\d+/)?.[0] ?? NaN)).toBeLessThanOrEqual(1);
      expect(await runAgentBrowser(session, 'snapshot')).toContain('link "Find your mentor"');

      await runAgentBrowser(
        session,
        'screenshot',
        resolve(integrationArtifactsDirectory, 'home-narrow.png'),
        '--full',
      );
    } catch (error) {
      await captureBrowserFailure(session, 'home');
      throw error;
    } finally {
      await runAgentBrowser(session, 'set', 'viewport', '1280', '900').catch(() => undefined);
      await closeAgentBrowser(session);
    }
  });

  describe('with a published mentor', () => {
    const session = `home-mentor-band-${process.pid}`;

    afterEach(async () => {
      await closeAgentBrowser(session);
      await resetPublishedMentorProfile(databaseUrl);
    });

    it('introduces a real mentor and links to their page', async () => {
      const baseUrl = inject('integrationBaseUrl');
      const mentor = await seedOfferReadyMentor(databaseUrl);

      try {
        await runAgentBrowser(session, 'open', `${baseUrl}/`);
        await runAgentBrowser(session, 'wait', '--text', 'See who you will work with.');
        const snapshot = await runAgentBrowser(session, 'snapshot');

        expect(snapshot).toContain('heading "See who you will work with."');
        expect(snapshot).toContain('Mock Mentor');
        expect(snapshot).toContain('I build TypeScript systems');
        expect(snapshot).toContain('link "Meet Mock Mentor"');
        // With the band rendered, the header's jump to it comes back.
        expect(snapshot).toContain('link "Meet a mentor"');

        // `get attr` takes the selector first and the attribute second.
        const href = await runAgentBrowser(
          session,
          'get',
          'attr',
          '.dm-home-mentor-card a',
          'href',
        );
        expect(href).toContain(`/m/${mentor.slug}`);

        // The band carries the mentor, never a score: N02 as narrowed by D26.
        expectAbsent(
          snapshot,
          { text: /rating|review|out of 5/i },
          {
            tree: 'the home page mentor band',
            provenBy: [{ role: 'heading', text: 'See who you will work with.' }],
          },
        );

        await runAgentBrowser(
          session,
          'screenshot',
          resolve(integrationArtifactsDirectory, 'home-mentor-band.png'),
          '--full',
        );

        // The attribute is not the point — arriving is. Follow the band to the real page.
        await clickNamed(session, 'link', /^Meet Mock Mentor$/);
        // The home page already shows the name, so wait on the URL, not the text.
        await runAgentBrowser(session, 'wait', '--url', `**/m/${mentor.slug}`);
        expect(await runAgentBrowser(session, 'get', 'url')).toContain(`/m/${mentor.slug}`);
      } catch (error) {
        await captureBrowserFailure(session, 'home-mentor-band');
        throw error;
      }
    });
  });
});
