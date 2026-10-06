import { z } from 'zod';
import { DEMO_NOW } from './flow';
import type { DemoUser } from './auth-model';
import { sessionForUser, sessionKey, type ConfirmedSession } from './session-view-model';

export type SessionPhase = 'upcoming' | 'open' | 'ended' | 'cancelled';
export type SessionNote = { version: number; body: string; state: 'awaiting-approval' | 'approved' | 'declined'; comment: string };
export type SessionState = {
  phase: SessionPhase;
  hoursBefore: number;
  answerDraft: string;
  answer: string;
  noteDraft: string;
  notes: SessionNote[];
  messages: { authorId: string; author: string; body: string }[];
  refund: number | null;
};
export type SessionResult = { ok: true; data: SessionState } | { ok: false; error: { code: string; message: string } };
export const sessionActions = ['message', 'answer', 'note', 'approve', 'decline', 'cancel'] as const;
export type SessionAction = typeof sessionActions[number];
export const documentSchema = z.object({ body: z.string().trim().min(1, 'Write the answer or note before saving.').max(20000, 'Keep this text within 20,000 characters.'), intent: z.enum(['draft', 'send']) });
export const messageSchema = z.object({ message: z.string().trim().min(1, 'Write a message before sending.').max(4000, 'Keep this message under 4,000 characters.') });
export const declineSchema = z.object({ comment: z.string().trim().min(1, 'Tell the mentor what needs to change.').max(2000, 'Keep your comment under 2,000 characters.') });
const fail = (code: string, message: string): SessionResult => ({ ok: false, error: { code, message } });
export const cancellationRefund = (price: number, hoursBefore: number) => hoursBefore >= 24 ? price : 0;

/** In-memory design preview. Session data outlives component and account switches, never a reload. */
export function createSessionDemo() {
  const sessions = new Map<string, { booking: ConfirmedSession; state: SessionState }>();
  const listeners = new Set<() => void>();
  let failNext = false;
  const notify = () => listeners.forEach(listener => listener());
  const demo = {
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    ensure(booking: ConfirmedSession): SessionState {
      const key = sessionKey(booking);
      let record = sessions.get(key);
      if (!record) {
        const hoursBefore = (Date.parse(booking.slot.start) - DEMO_NOW) / 3_600_000;
        const phase = hoursBefore > 0 ? 'upcoming' : hoursBefore > -booking.duration / 60 ? 'open' : 'ended';
        record = { booking: structuredClone(booking), state: { phase, hoursBefore, answerDraft: '', answer: '', noteDraft: '', notes: [], messages: [], refund: null } };
        sessions.set(key, record);
      }
      return record.state;
    },
    read(key: string, user: DemoUser | null): SessionState | null {
      const record = sessions.get(key);
      if (!record || !sessionForUser(record.booking, user)) return null;
      const snapshot = structuredClone(record.state);
      if (user!.id !== record.booking.mentorId) { snapshot.answerDraft = ''; snapshot.noteDraft = ''; }
      return snapshot;
    },
    getDeclineCount(user: DemoUser | null): number | null {
      if (!user?.roles.includes('operator')) return null;
      return [...sessions.values()].reduce((total, record) => total + record.state.notes.filter(note => note.state === 'declined').length, 0);
    },
    getBookingFor(user: DemoUser | null, key: string) {
      const record = sessions.get(key);
      return record ? sessionForUser(record.booking, user) : null;
    },
    preview(booking: ConfirmedSession, phase: Exclude<SessionPhase, 'cancelled'>, hoursBefore: number) {
      const state = demo.ensure(booking);
      // Cancelled sessions cannot be reopened by changing the demo clock.
      if (state.phase === 'cancelled') return;
      sessions.get(sessionKey(booking))!.state = { ...state, phase, hoursBefore };
      notify();
    },
    setFailure(value: boolean) { failNext = value; notify(); },
    getFailure: () => failNext,
    reset() { sessions.clear(); failNext = false; notify(); },
    act(key: string, user: DemoUser | null, action: SessionAction, data: unknown): SessionResult {
      const record = sessions.get(key);
      if (!user) return fail('unauthorized', 'Sign in again before continuing.');
      if (!record) return fail('not_found', 'This session is no longer available.');
      if (!sessionForUser(record.booking, user)) return fail('forbidden', 'Only the two participants can access this session.');
      const mentor = user.id === record.booking.mentorId && user.roles.includes('mentor');
      const mentee = user.id === record.booking.buyerId && user.roles.includes('mentee');
      if (['answer', 'note'].includes(action) && !mentor) return fail('forbidden', 'Only this session’s mentor can write the answer and private note.');
      if (['approve', 'decline', 'cancel'].includes(action) && !mentee) return fail('forbidden', 'Only this session’s mentee can take this action.');
      const current = record.state;
      if (current.phase === 'cancelled') return fail('conflict', 'This session was cancelled. It cannot be changed.');
      if (action === 'message' && current.phase !== 'open') return fail('conflict', 'Messages can be sent only during the session.');
      if (['answer', 'note', 'approve', 'decline'].includes(action) && current.phase === 'upcoming') return fail('conflict', 'This action is available once the session starts.');
      if (action === 'cancel' && (current.phase !== 'upcoming' || current.hoursBefore <= 0)) return fail('conflict', 'This session has already started and cannot be cancelled.');
      if (action === 'answer' && current.notes.some(note => note.state === 'approved')) return fail('conflict', 'The written answer is frozen because the private note is approved.');
      if (action === 'note' && !current.answer) return fail('conflict', 'Post the written answer before drafting the private note.');
      const latest = current.notes[0];
      if (['approve', 'decline'].includes(action) && latest?.state !== 'awaiting-approval') return fail('conflict', 'There is no note waiting for your review.');
      if (action === 'note' && latest && latest.state !== 'declined') return fail('conflict', 'Wait for the mentee’s response before changing this note.');
      const parsed = action === 'message' ? messageSchema.safeParse(data)
        : action === 'answer' || action === 'note' ? documentSchema.safeParse(data)
          : action === 'decline' ? declineSchema.safeParse(data) : z.object({}).safeParse(data);
      if (!parsed.success) return fail('validation_failed', parsed.error.issues[0].message);
      if (failNext) { failNext = false; notify(); return fail('service_unavailable', 'The request could not be saved. Your entries are still here. Try again.'); }
      const next = structuredClone(current);
      if (action === 'message') {
        const { message } = messageSchema.parse(data);
        next.messages.push({ authorId: user.id, author: user.displayName, body: message });
      } else if (action === 'answer' || action === 'note') {
        const { body, intent } = documentSchema.parse(data);
        if (action === 'answer') { next.answerDraft = body; if (intent === 'send') next.answer = body; }
        else { next.noteDraft = body; if (intent === 'send') next.notes.unshift({ version: (latest?.version ?? 0) + 1, body, state: 'awaiting-approval', comment: '' }); }
      } else if (action === 'approve') next.notes[0].state = 'approved';
      else if (action === 'decline') { next.notes[0].state = 'declined'; next.notes[0].comment = declineSchema.parse(data).comment; }
      else { next.phase = 'cancelled'; next.refund = cancellationRefund(record.booking.price, current.hoursBefore); }
      record.state = next;
      notify();
      return { ok: true, data: demo.read(key, user)! };
    },
  };
  return demo;
}
