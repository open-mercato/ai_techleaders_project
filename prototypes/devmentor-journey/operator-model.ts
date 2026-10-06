import { z } from 'zod';
import type { MentorProfile } from './mentor-model';
import type { DemoUser } from './auth-model';
import { DEMO_NOW } from './flow';
import { INITIAL_SESSION, sessionForUser, sessionKey, type ConfirmedSession } from './session-view-model';

export const OPERATOR_STACKS = ['TypeScript', 'React', 'Python', 'AI agents'] as const;
export const invitationSchema = z.object({ email: z.string().trim().email('Enter a valid email address.').transform(value => value.toLowerCase()), stack: z.enum(OPERATOR_STACKS) });
const amount = z.number().int('Use whole PLN amounts.').positive('Use an amount above zero.');
export const settingsSchema = z.object({ minimum25: amount, maximum25: amount, minimum50: amount, maximum50: amount, platformFee: z.number('Enter a platform fee.').min(0, 'Use a fee between 0 and 100%.').max(100, 'Use a fee between 0 and 100%.') })
  .refine(value => value.maximum25 >= value.minimum25, { path: ['maximum25'], message: 'Maximum must be at least the minimum.' })
  .refine(value => value.maximum50 >= value.minimum50, { path: ['maximum50'], message: 'Maximum must be at least the minimum.' });
export const disputeSchema = z.object({ key: z.string(), reason: z.string().trim().min(1, 'Describe what was missing or incorrect.').max(2000) });
export type DisputeContext = { booking: ConfirmedSession; phase: string; messages: { author: string; body: string }[] };
export const outcomeSchema = z.object({ id: z.string(), outcome: z.enum(['no_refund', 'manual_refund']), note: z.string().trim().min(1, 'Explain the outcome for both participants.').max(2000) });
export type OperatorSettings = z.infer<typeof settingsSchema>;
export type OperatorInvitation = { id: string; email: string; stack: string; acceptedAt: number | null; publishedAt: number | null; ownerId?: string };
export type OperatorBatch = { number: number; invitations: OperatorInvitation[] };
export type OperatorDispute = { id: string; bookingKey: string; session: string; menteeId: string; mentorId: string; reason: string; messages: { author: string; body: string }[]; outcome: 'no_refund' | 'manual_refund' | null; note: string | null };
export type OperatorResult = { ok: true; data: { saved: true } } | { ok: false; error: { code: string; message: string; fieldErrors?: Record<string, string[]> } };
export type BatchPreview = 'active' | 'full' | 'stopped' | 'empty';
export const DEFAULT_SETTINGS: OperatorSettings = { minimum25: 90, maximum25: 600, minimum50: 180, maximum50: 1200, platformFee: 20 };
const TWO_WEEKS = 14 * 24 * 60 * 60 * 1000;
const failure = (code: string, message: string): OperatorResult => ({ ok: false, error: { code, message } });
const success: OperatorResult = { ok: true, data: { saved: true } };
const copy = <T,>(value: T): T => structuredClone(value);
export function invitationProgress(invitation: OperatorInvitation, now: number) {
  if (invitation.acceptedAt === null) return 'Awaiting acceptance';
  if (invitation.publishedAt !== null && invitation.publishedAt <= invitation.acceptedAt + TWO_WEEKS) return 'Published within two weeks';
  return now <= invitation.acceptedAt + TWO_WEEKS ? 'Within publishing window' : 'Publishing window missed';
}
export function batchReport(batch: OperatorBatch, now: number) {
  return { sent: batch.invitations.length, accepted: batch.invitations.filter(item => item.acceptedAt !== null).length, published: batch.invitations.filter(item => invitationProgress(item, now) === 'Published within two weeks').length };
}
export function createOperatorDemo() {
  let settings = { ...DEFAULT_SETTINGS };
  let failNext = false;
  let batches: OperatorBatch[] = [];
  let disputes: OperatorDispute[] = [];
  let selectedInvitation: string | null = null;
  function stopped() {
    const first = batches[0];
    if (!first || first.invitations.length < 20) return false;
    const accepted = first.invitations.filter(item => item.acceptedAt !== null);
    return accepted.length > 0 && accepted.every(item => DEMO_NOW > item.acceptedAt! + TWO_WEEKS) && batchReport(first, DEMO_NOW).published < 5;
  }
  function authorize(user: DemoUser | null): OperatorResult | null {
    if (!user) return failure('unauthorized', 'Sign in again before saving.');
    if (!user.roles.includes('operator')) return failure('forbidden', 'Only an operator can save these changes.');
    if (failNext) { failNext = false; return failure('service_unavailable', 'The request failed. Your entries are still here; try again.'); }
    return null;
  }
  function validate<T>(schema: z.ZodType<T>, input: unknown, save: (value: T) => OperatorResult) {
    const parsed = schema.safeParse(input);
    if (parsed.success) return save(parsed.data);
    return { ok: false, error: { code: 'validation_failed', message: 'Check the highlighted fields.', fieldErrors: z.flattenError(parsed.error).fieldErrors as Record<string, string[]> } } as OperatorResult;
  }
  function setBatchPreview(mode: BatchPreview) {
    selectedInvitation = null;
    const count = mode === 'empty' ? 0 : mode === 'active' ? 4 : 20;
    batches = [{ number: 1, invitations: Array.from({ length: count }, (_, index) => ({ id: `inv-${index + 1}`, email: `mentor${index + 1}@example.test`, stack: OPERATOR_STACKS[index % 4], acceptedAt: index === 3 && mode === 'active' ? null : DEMO_NOW - (mode === 'stopped' ? 15 : 2) * 86400000, publishedAt: index < 2 ? DEMO_NOW - 86400000 * (mode === 'stopped' ? 14 : 1) : null })) }];
  }
  function reset() {
    settings = { ...DEFAULT_SETTINGS }; failNext = false; setBatchPreview('active');
    disputes = [{ id: 'DM-1042', bookingKey: sessionKey(INITIAL_SESSION), session: 'A clearer TypeScript result', menteeId: 'jordan', mentorId: 'alex', reason: 'The answer explains the types, but it does not cover migrating the existing callers.', messages: [{ author: 'Jordan Lee', body: 'How can I make the result type clearer without breaking the existing consumers?' }, { author: 'Alex Laurent', body: 'Use an explicit discriminator, then keep success and failure data in separate branches.' }], outcome: null, note: null }];
  }
  reset();
  return {
    reset, setBatchPreview,
    selectInvitation(id: string) { selectedInvitation = id; },
    clearInvitation() { selectedInvitation = null; },
    getSelectedInvitation() { const invitation = batches.flatMap(batch => batch.invitations).find(item => item.id === selectedInvitation); return invitation ? { id: invitation.id, email: invitation.email } : null; },
    markAccepted(id: string, user: DemoUser) {
      const invitation = batches.flatMap(batch => batch.invitations).find(item => item.id === id);
      if (!invitation || invitation.email !== user.email || invitation.acceptedAt !== null) return false;
      invitation.acceptedAt = DEMO_NOW; invitation.ownerId = user.id; return true;
    },
    syncMentors(profiles: MentorProfile[]) {
      for (const batch of batches) for (const invitation of batch.invitations) {
        if (!invitation.ownerId || invitation.acceptedAt === null || invitation.publishedAt !== null) continue;
        const profile = profiles.find(item => item.ownerId === invitation.ownerId);
        if (profile && profile.published && profile.prices[25] !== null && profile.prices[50] !== null && profile.slots.some(slot => !slot.blockedReason && Date.parse(slot.start) >= DEMO_NOW + 7200000)) invitation.publishedAt = DEMO_NOW;
      }
    },
    setFailure(value: boolean) { failNext = value; },
    getFailure: () => failNext,
    getSettings: () => ({ ...settings }),
    getState(user: DemoUser | null) { return user?.roles.includes('operator') ? copy({ settings, batches, disputes, stopped: stopped() }) : null; },
    getParticipantDispute(user: DemoUser | null, key: string) { const dispute = disputes.find(item => item.bookingKey === key); return user && dispute && ((user.id === dispute.menteeId && user.roles.includes('mentee')) || (user.id === dispute.mentorId && user.roles.includes('mentor'))) ? copy(dispute) : null; },
    raise(user: DemoUser | null, input: unknown, context: DisputeContext | null): OperatorResult {
      if (!user) return failure('unauthorized', 'Sign in again before reporting a concern.');
      if (!context || !sessionForUser(context.booking, user)) return failure('forbidden', 'Only a participant can report a concern about this session.');
      if (context.phase !== 'open' && context.phase !== 'ended') return failure('not_started', 'A concern can be reported after the session starts.');
      return validate(disputeSchema, input, value => {
        if (value.key !== sessionKey(context.booking)) return failure('forbidden', 'The session reference does not match.');
        if (disputes.some(item => item.bookingKey === value.key && !item.outcome)) return failure('duplicate', 'This session already has an open dispute.');
        if (failNext) { failNext = false; return failure('service_unavailable', 'The request failed. Your entries are still here; try again.'); }
        disputes.unshift({ id: `DM-${1042 + disputes.length}`, bookingKey: value.key, session: `${context.booking.buyerName} with ${context.booking.mentorName}`, menteeId: context.booking.buyerId, mentorId: context.booking.mentorId, reason: value.reason, messages: copy(context.messages), outcome: null, note: null });
        return success;
      });
    },
    invite(user: DemoUser | null, input: unknown): OperatorResult {
      const denied = authorize(user); if (denied) return denied;
      if (stopped()) return failure('invitations_stopped', 'Invitations are stopped. Interview the decliners before resuming.');
      const batch = batches[batches.length - 1];
      if (batch.invitations.length >= 20) return failure('batch_full', 'This batch is full. Open a new batch deliberately.');
      return validate(invitationSchema, input, value => {
        if (batches.some(item => item.invitations.some(invitation => invitation.email === value.email))) return failure('duplicate', 'This email already has an invitation.');
        batch.invitations.push({ ...value, id: `batch-${batch.number}-${batch.invitations.length + 1}`, acceptedAt: null, publishedAt: null }); return success;
      });
    },
    openBatch(user: DemoUser | null): OperatorResult {
      const denied = authorize(user); if (denied) return denied;
      if (stopped()) return failure('invitations_stopped', 'Invitations are stopped. Interview the decliners before resuming.');
      if (batches[batches.length - 1].invitations.length < 20) return failure('batch_open', 'Use the remaining places in this batch first.');
      batches.push({ number: batches.length + 1, invitations: [] }); return success;
    },
    saveSettings(user: DemoUser | null, input: unknown): OperatorResult {
      const denied = authorize(user); if (denied) return denied;
      return validate(settingsSchema, input, value => { settings = value; return success; });
    },
    resolve(user: DemoUser | null, input: unknown): OperatorResult {
      const denied = authorize(user); if (denied) return denied;
      return validate(outcomeSchema, input, value => {
        const dispute = disputes.find(item => item.id === value.id);
        if (!dispute) return failure('not_found', 'This dispute could not be found.');
        if (dispute.outcome) return failure('already_resolved', 'An outcome has already been recorded.');
        dispute.outcome = value.outcome; dispute.note = value.note; return success;
      });
    },
  };
}
