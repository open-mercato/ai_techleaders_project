// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { InvitationBatchSummary } from './InvitationBatchSummary';
afterEach(cleanup);
it('keeps acceptance separate from the publishing count and shows remaining places', () => {
  render(<InvitationBatchSummary number={2} sent={12} accepted={8} published={3}/>);
  expect(screen.getByRole('heading', { name: 'Batch 2' })).toBeTruthy();
  expect(screen.getByText('12 of 20')).toBeTruthy();
  expect(screen.getByText('Published within two weeks')).toBeTruthy();
  expect(screen.getByRole('status').textContent).toContain('8 places remain');
});
it.each([{ sent: 0, pending: false, text: 'No invitations yet' }, { sent: 20, pending: false, text: 'This batch is full' }, { sent: 1, pending: true, text: 'Saving invitation' }])('explains $text', ({sent,pending,text}) => {
  render(<InvitationBatchSummary number={1} sent={sent} accepted={0} published={0} pending={pending} actions={<button>Continue</button>}/>);
  expect(screen.getByRole('status').textContent).toContain(text);
  expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
});
it('announces the stop rule with the required recovery', () => {
  render(<InvitationBatchSummary number={1} sent={20} accepted={20} published={3} stopped/>);
  expect(screen.getByRole('alert').textContent).toContain('Interview the decliners');
  expect(screen.queryByRole('status')).toBeNull();
});
