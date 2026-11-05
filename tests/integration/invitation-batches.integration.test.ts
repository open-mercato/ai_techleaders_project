import { resolve } from 'node:path';
import { Invitation, InvitationBatch } from '@devmentor/db';
import { afterAll, describe, expect, inject, it } from 'vitest';
import {
  captureBrowserFailure,
  closeAgentBrowser,
  integrationArtifactsDirectory,
  runAgentBrowser,
  signInAs,
  signInCookieHeader,
} from './agent-browser';
import { clickNamed } from './browser-actions';
import { CSRF_HEADERS, withOrm } from './fixtures/booking';
import { waitForMail } from './mail';

/**
 * TC-INVITE-BATCH-001 (E05-S01, #30): the operator invites mentors in batches of 20 from
 * `/admin/invitations`, and nobody else can.
 *
 * The scenario owns its rows: the invitation it creates (by address) and the batch it opens
 * (by id) are removed in `afterAll`, so later scenarios never inherit a batch that would
 * shift the next number or count towards the D18 test batch.
 */

const INVITEE = `batch-invitee-${process.pid}@devmentor.test`;

interface Overview {
  batches: { id: string; number: number }[];
  stop: { stopped: boolean };
}

describe('TC-INVITE-BATCH-001 invitation batches', () => {
  const databaseUrl = inject('integrationDatabaseUrl');
  const operatorSession = `invite-batch-operator-${process.pid}`;
  const mentorSession = `invite-batch-mentor-${process.pid}`;
  const opened: string[] = [];

  afterAll(async () => {
    await withOrm(databaseUrl, async (orm) => {
      const em = orm.em.fork();
      await em.nativeDelete(Invitation, { email: INVITEE });
      if (opened.length > 0) await em.nativeDelete(InvitationBatch, { id: { $in: opened } });
    });
  });

  it('opens batch 1, creates an invitation, and shows its link once with the count line', async () => {
    const baseUrl = inject('integrationBaseUrl');
    const operator = await signInCookieHeader(baseUrl, 'mock-operator');
    const before = await fetch(`${baseUrl}/api/operator/invitation-batches`, {
      headers: { cookie: operator },
    });
    const { data: initial } = (await before.json()) as { data: Overview };
    // The seed has no invitations, and every other scenario removes the batch it made.
    expect(initial.batches, 'a previous scenario left an invitation batch behind').toEqual([]);
    expect(initial.stop.stopped).toBe(false);

    try {
      await signInAs(operatorSession, baseUrl, 'mock-operator');
      await runAgentBrowser(operatorSession, 'open', `${baseUrl}/admin/invitations`);
      await runAgentBrowser(operatorSession, 'wait', '--text', 'No invitation batches yet');
      const empty = await runAgentBrowser(operatorSession, 'snapshot');
      expect(empty).toContain('heading "Invitations"');
      expect(empty).toContain('link "Invitations"');
      // Nothing is offered but the deliberate act of opening a batch (R17).
      expect(empty).not.toContain('button "Create invitation"');

      await clickNamed(operatorSession, 'button', /^Open batch 1$/);
      await runAgentBrowser(operatorSession, 'wait', '--text', '20 places left in Batch 1');

      const afterOpen = await fetch(`${baseUrl}/api/operator/invitation-batches`, {
        headers: { cookie: operator },
      });
      const { data: overview } = (await afterOpen.json()) as { data: Overview };
      expect(overview.batches.map((batch) => batch.number)).toEqual([1]);
      opened.push(...overview.batches.map((batch) => batch.id));

      await runAgentBrowser(operatorSession, 'find', 'label', 'Email', 'fill', INVITEE);
      await clickNamed(operatorSession, 'checkbox', /^React$/);
      await clickNamed(operatorSession, 'button', /^Create invitation$/);
      await runAgentBrowser(operatorSession, 'wait', '--text', `Invitation created for ${INVITEE}`);
      await runAgentBrowser(
        operatorSession,
        'wait',
        '--text',
        '1 of 20 sent, 0 accepted, 0 published within two weeks',
      );

      const created = await runAgentBrowser(operatorSession, 'snapshot');
      expect(created).toContain('textbox "Invitation link"');
      expect(created).toContain('We emailed this link');
      expect(created).toContain(`cell "${INVITEE}"`);
      expect(created).toContain('19 places left in Batch 1');

      await runAgentBrowser(
        operatorSession,
        'screenshot',
        resolve(integrationArtifactsDirectory, 'admin-invitations-created.png'),
        '--full',
      );

      // The mail carries the same single-use link the panel showed.
      const mail = await waitForMail(INVITEE);
      expect(mail.subject).toContain('invited to mentor');
      expect(mail.text).toMatch(/\/invitation\/[A-Za-z0-9_-]+/);

      // Shown once: a reload lists the row but never the link again.
      await runAgentBrowser(operatorSession, 'open', `${baseUrl}/admin/invitations`);
      await runAgentBrowser(operatorSession, 'wait', '--text', INVITEE);
      const reloaded = await runAgentBrowser(operatorSession, 'snapshot');
      expect(reloaded).not.toContain('textbox "Invitation link"');
    } catch (error) {
      await captureBrowserFailure(operatorSession, 'invitation-batches-operator');
      throw error;
    } finally {
      await closeAgentBrowser(operatorSession);
    }
  });

  it('refuses a mentor on the screen and on every operator invitation route', async () => {
    const baseUrl = inject('integrationBaseUrl');
    const mentor = await signInCookieHeader(baseUrl, 'mock-mentor');

    const list = await fetch(`${baseUrl}/api/operator/invitation-batches`, {
      headers: { cookie: mentor },
    });
    expect(list.status).toBe(403);
    const open = await fetch(`${baseUrl}/api/operator/invitation-batches`, {
      method: 'POST',
      headers: { ...CSRF_HEADERS, cookie: mentor },
    });
    expect(open.status).toBe(403);
    const create = await fetch(`${baseUrl}/api/operator/invitations`, {
      method: 'POST',
      headers: { ...CSRF_HEADERS, cookie: mentor },
      body: JSON.stringify({
        batchId: opened[0] ?? '40000000-0000-4000-8000-000000000001',
        email: 'sneaky@devmentor.test',
        stackTags: ['React'],
      }),
    });
    expect(create.status).toBe(403);
    expect(
      await withOrm(databaseUrl, (orm) =>
        orm.em.fork().count(Invitation, { email: 'sneaky@devmentor.test' })),
    ).toBe(0);

    try {
      await signInAs(mentorSession, baseUrl, 'mock-mentor');
      await runAgentBrowser(mentorSession, 'open', `${baseUrl}/admin/invitations`);
      const landed = await runAgentBrowser(mentorSession, 'get', 'url');
      expect(new URL(landed).pathname).not.toBe('/admin/invitations');
      const view = await runAgentBrowser(mentorSession, 'snapshot');
      expect(view).not.toContain('heading "Invitations"');
    } catch (error) {
      await captureBrowserFailure(mentorSession, 'invitation-batches-mentor');
      throw error;
    } finally {
      await closeAgentBrowser(mentorSession);
    }
  });
});
