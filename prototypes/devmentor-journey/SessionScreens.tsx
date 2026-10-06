import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowLeft, CalendarDays, ChevronDown, Clock3, MessageSquare } from 'lucide-react';
import { AccessStatus, Button, Card, CancellationSummary, MentorReviewForm, MentorReviews, NoteReview, SessionCard, SessionDocumentEditor, SessionTranscript, VersionHistory, WrittenAnswer, type MentorReview, type MentorReviewValues, type SessionMessage } from '@devmentor/ui';
import { apiCall, CrudForm, EmptyState, ErrorMessage, WorkflowAction } from '@devmentor/ui/backend';
import { PublicPage, Screen, Workspace } from './Frame';
import { useAuth } from './auth-context';
import { navigate } from './navigation';
import { money, timeLabel as formatTime, type Slot } from './flow';
import { INITIAL_SESSION, sessionForUser, sessionKey, type ConfirmedSession } from './session-view-model';
import { cancellationRefund, declineSchema, messageSchema, type SessionAction, type SessionPhase } from './session-model';
import { SESSION_ENDPOINT, sessionDemo } from './session-runtime';
import './text-session.css';

export interface SessionScreensProps {
  session?: ConfirmedSession;
  sessions?: ConfirmedSession[];
  onSelectSession?: (session: ConfirmedSession) => void;
  hasBooking?: boolean;
  mentorName?: string;
  menteeName?: string;
  isMentor?: boolean;
  onViewMentor?: () => void;
  duration: 25 | 50;
  startsAt: string;
  dateLabel: string;
  timeLabel: string;
  timeZone: string;
  slots: Slot[];
  sessionPrice: number;
  prices: { 25: number; 50: number };
  onPricesChange?: (prices: { 25: number; 50: number }) => void;
  onSlotAdded?: (startsAt: string) => void;
  submittedReview: MentorReview | null;
  onReviewSubmit: (values: MentorReviewValues) => Promise<void>;
}
const atMinute = (start: string, minute: number) => new Date(Date.parse(start) + minute * 60_000).toISOString();
const initials = (name: string) => name.split(' ').map(word => word[0]).slice(0, 2).join('');
const phaseLabels = { upcoming: 'Upcoming', open: 'In progress', ended: 'Session ended', cancelled: 'Cancelled' };

export function SessionDemoControls({ session }: { session: ConfirmedSession }) {
  const state = useSyncExternalStore(sessionDemo.subscribe, () => sessionDemo.ensure(session));
  const failure = useSyncExternalStore(sessionDemo.subscribe, sessionDemo.getFailure);
  return <aside className="proto-auth-controls" aria-label="Session demo controls"><div><h2>Session demo controls</h2><p>Move the demo clock to review conversation, authoring and cancellation states. Saves stay in this visit.</p></div><div className="proto-auth-control-grid">
    <label>Session time<select value={state.phase} disabled={state.phase === 'cancelled'} onChange={event => sessionDemo.preview(session, event.target.value as Exclude<SessionPhase, 'cancelled'>, state.hoursBefore)}><option value="upcoming">Before the session</option><option value="open">During the session</option><option value="ended">After the session</option>{state.phase === 'cancelled' && <option value="cancelled">Cancelled</option>}</select></label>
    <label>Cancellation timing<select value={state.hoursBefore} disabled={state.phase !== 'upcoming'} onChange={event => sessionDemo.preview(session, 'upcoming', Number(event.target.value))}>{![48,24,12].includes(state.hoursBefore) && <option value={state.hoursBefore}>{state.hoursBefore} hours before (current preview)</option>}<option value={48}>48 hours before (full refund)</option><option value={24}>Exactly 24 hours (full refund)</option><option value={12}>12 hours before (no refund)</option></select></label>
    <label className="proto-demo-checkbox"><input type="checkbox" checked={failure} onChange={event => sessionDemo.setFailure(event.target.checked)}/>Fail the next session request</label>
  </div></aside>;
}

export function SessionScreens({ session = INITIAL_SESSION, sessions = [], onSelectSession, hasBooking = true, mentorName: mentor = 'Alex Laurent', menteeName: mentee = 'Jordan Lee', onViewMentor = () => navigate('s1'), duration, startsAt, dateLabel, timeLabel, timeZone, sessionPrice, submittedReview, onReviewSubmit }: SessionScreensProps) {
  const auth = useAuth();
  const user = auth?.user ?? null;
  const state = useSyncExternalStore(sessionDemo.subscribe, () => sessionDemo.ensure(session));
  const permitted = hasBooking && !!sessionForUser(session, user);
  const isMentor = permitted && user?.id === session.mentorId;
  const mentorFirst = mentor.split(' ')[0];
  const counterpart = isMentor ? mentee : mentor;
  const key = sessionKey(session);
  const endpoint = (action: SessionAction) => `${SESSION_ENDPOINT}/${encodeURIComponent(key)}/${action}`;
  const [showDecline, setShowDecline] = useState(false);
  const [confirmApproval, setConfirmApproval] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<'answer' | 'note' | null>(null);
  const conversationRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.messages.length === 0 || state.phase !== 'open') return;
    const conversation = conversationRef.current;
    if (!conversation?.closest('.screen')?.classList.contains('is-current')) return;
    // SessionTranscript always renders this history region.
    const history = conversation.querySelector<HTMLElement>('.dm-transcript-history')!;
    history.scrollTop = history.scrollHeight;
    conversation.querySelector<HTMLTextAreaElement>('textarea')?.focus({ preventScroll: true });
  }, [state.messages.length, state.phase]);
  const latest = state.notes[0];
  const ended = state.phase === 'ended';
  const canAuthor = ended || state.phase === 'open';
  const denied = <AccessStatus state="forbidden" actions={<Button onClick={() => navigate('s6')}>Back to my sessions</Button>}/>;
  const versions = state.notes.map(note => ({ version: note.version, author: mentor, updatedAt: atMinute(startsAt, duration + note.version), dateLabel: `After the session, version ${note.version}`, state: note.state, detail: note.comment || (note.state === 'approved' ? 'Approved in full. This note remains private.' : 'Sent to the mentee for approval.') }));
  const messages: SessionMessage[] = state.messages.map((message, index) => ({ id: `message-${index}`, author: message.author, initials: initials(message.author), isOwn: message.authorId === user?.id, body: message.body, delivery: 'sent', sentAt: atMinute(startsAt, index + 1), timeLabel: formatTime(atMinute(startsAt, index + 1), timeZone) }));
  async function request(action: SessionAction, body: unknown) {
    setBusy(true); setError('');
    const result = await apiCall(endpoint(action), { body });
    setBusy(false);
    if (!result.ok) setError(result.error.message);
  }
  const sessionBack = <Button intent="neutral" appearance="ghost" onClick={() => navigate('s6')}>Back to my sessions</Button>;
  const noNote = <EmptyState title="No private note yet" description={isMentor ? 'Write the decisions and next steps, then send the note to your mentee for approval.' : `${mentorFirst} will send a private note for you to review after the session.`} action={canAuthor && isMentor ? <Button onClick={() => navigate('s34')}>Draft private note</Button> : sessionBack}/>;
  function note(actions?: React.ReactNode) { return latest ? <NoteReview title="Session decisions and next steps" version={latest.version} state={latest.state} body={<p style={{ whiteSpace: 'pre-wrap' }}>{latest.body}</p>} author={mentor} updatedLabel="Saved after your text session" declineComment={latest.comment} actions={actions}/> : noNote; }
  function editor(kind: 'answer' | 'note', revision = false) {
    if (!permitted || !isMentor) return denied;
    if (state.phase === 'cancelled') return <EmptyState title="This session was cancelled" description="There is no answer or private note to write for a cancelled session." action={sessionBack}/>;
    if (!canAuthor) return <EmptyState title="Authoring opens when the session starts" description="Return once your session starts to write the answer and agreed next steps." action={sessionBack}/>;
    if (kind === 'answer' && latest?.state === 'approved') return <EmptyState title="Your answer is final" description="Approving the private note also freezes the written answer. Both participants can read it here." action={<Button onClick={() => navigate('s8')}>Read written answer</Button>}/>;
    if (kind === 'note' && !state.answer) return <EmptyState title="Post the written answer first" description="The private note records the decisions from your answer and conversation." action={<Button onClick={() => navigate('s33')}>Write your answer</Button>}/>;
    if (kind === 'note' && latest && latest.state !== 'declined') return <EmptyState title={latest.state === 'approved' ? 'This note is approved' : 'The mentee is reviewing this note'} description="You can read the saved version and its history." action={<Button onClick={() => navigate('s9')}>View private note</Button>}/>;
    return <div className="dm-product-stack"><header><span className="dm-product-eyebrow">Session with {mentee}</span><h1 className="dm-product-heading">{kind === 'answer' ? state.answer ? 'Replace the answer' : 'Write your answer' : revision ? 'Revise the private note' : 'Draft a private note'}</h1><p className="dm-product-muted">{kind === 'answer' ? 'Give your mentee an explanation they can return to after the conversation.' : 'The mentee reviews the complete note. Only the two of you can access an approved version.'}</p></header>{revision && note()}<Card className="dm-product-panel"><SessionDocumentEditor key={`${key}-${kind}-${latest?.version ?? 0}`} kind={kind} initialBody={kind === 'answer' ? state.answerDraft : state.noteDraft} endpoint={endpoint(kind)} onCancel={() => { setSaved(null); navigate(kind === 'answer' ? 's8' : 's9'); }} onSaved={data => { const next = data as typeof state; if (kind === 'answer' && next.answer === next.answerDraft) { setSaved(null); navigate('s8'); } else if (kind === 'note' && next.notes[0]?.state === 'awaiting-approval') { setSaved(null); navigate('s9'); } else setSaved(kind); }}/>{saved === kind && <p role="status" className="dm-product-callout">Draft saved. Only you can see it.</p>}</Card>{kind === 'note' && <VersionHistory versions={versions}/>}</div>;
  }
  return <>
    <Screen id="s6" title="My sessions" description="Confirmed bookings, conversations and saved session documents." refs={['#22', '#23']}><Workspace mentor={isMentor}><div className="dm-product-stack"><header><span className="dm-product-eyebrow">Your workspace</span><h1 className="dm-product-heading">My sessions</h1></header>{!permitted ? <EmptyState title="No sessions yet" description="Find a mentor and choose a time for your first session." action={<Button onClick={() => navigate('s19')}>Find a mentor</Button>}/> : <>
      <SessionCard title="Text mentoring session" participant={counterpart} startsAt={startsAt} dateLabel={`${dateLabel}, ${timeLabel}`} timeZone={timeZone} duration={duration} state={state.phase} actions={<>{state.phase === 'upcoming' && !isMentor && <Button intent="neutral" appearance="ghost" onClick={() => navigate('s35')}>Cancel session</Button>}<Button onClick={() => navigate(state.phase === 'cancelled' ? 's35' : 's7')}>{state.phase === 'cancelled' ? 'View cancellation' : state.phase === 'ended' ? 'View conversation' : 'Open text session'}</Button></>}/>
      <p className="dm-product-caption">Session fee: {money(sessionPrice)}. {duration}-minute text session.</p>
      {canAuthor && <div className="dm-product-actions"><Button intent="neutral" appearance="stroke" onClick={() => navigate('s8')}>Written answer</Button><Button intent="neutral" appearance="stroke" onClick={() => navigate('s9')}>Private note</Button></div>}
      {(ended || state.phase === 'open') && <Button intent="neutral" appearance="ghost" onClick={() => navigate('s37')}>Report a problem</Button>}
    </>}{sessions.map(other => <SessionCard key={sessionKey(other)} title="Text mentoring session" participant={other.buyerId === user?.id ? other.mentorName : other.buyerName} startsAt={other.slot.start} dateLabel={new Date(other.slot.start).toLocaleDateString('en-GB', { timeZone })} timeZone={timeZone} duration={other.duration} state={sessionDemo.ensure(other).phase} actions={<Button onClick={() => onSelectSession?.(other)}>Open session with {other.buyerId === user?.id ? other.mentorName : other.buyerName}</Button>}/>)}</div></Workspace></Screen>
    <Screen id="s7" title="Text session" description="Read and write during your booked session." refs={['#26', 'D27']} note="The in-product text conversation is simulated locally. Use Session demo controls above to move the clock."><PublicPage className="proto-session-page" navigation={<Button intent="neutral" appearance="stroke" onClick={() => navigate('s6')}><ArrowLeft aria-hidden="true"/>My sessions</Button>} footer={<Button intent="neutral" appearance="ghost" onClick={onViewMentor}>Mentor profile</Button>}>
      {!permitted ? denied : <div className="proto-session-room" ref={conversationRef}><header className="proto-session-heading"><div><p className="proto-eyebrow">Text session</p><h1>Your text session</h1></div><details className="proto-session-details"><summary>Session details<ChevronDown aria-hidden="true"/></summary><dl><div><dt>Participants</dt><dd>{mentor} and {mentee}</dd></div><div><dt>Date and time</dt><dd>{dateLabel}, {timeLabel}</dd></div><div><dt>Timezone</dt><dd>{timeZone}</dd></div><div><dt>Duration</dt><dd>{duration} minutes</dd></div><div><dt>Paid</dt><dd>{money(sessionPrice)}</dd></div><div><dt>Status</dt><dd>{phaseLabels[state.phase]}</dd></div></dl></details></header><div className="proto-session-facts"><span><CalendarDays aria-hidden="true"/>{dateLabel}, {timeLabel} ({timeZone})</span><span><Clock3 aria-hidden="true"/>{duration} minutes</span></div><div className="proto-conversation-surface"><header className="proto-conversation-heading"><span className="proto-conversation-avatar" aria-hidden="true">{initials(counterpart)}</span><div><h2>{counterpart}</h2><p>{isMentor ? 'Your mentee' : 'Your mentor'}</p></div><span className="dm-product-status"><MessageSquare aria-hidden="true"/>{phaseLabels[state.phase]}</span></header><SessionTranscript messages={messages} composer={state.phase === 'open' ? <div className="proto-conversation-reply"><CrudForm key={state.messages.length} schema={messageSchema} fields={[{ name: 'message', label: `Message to ${counterpart.split(' ')[0]}`, type: 'textarea', required: true, placeholder: 'Write a message or paste a code example…' }]} endpoint={endpoint('message')} submitLabel="Send message"/><p className="proto-composer-hint">Enter for a new line. Ctrl or ⌘ + Enter to send.</p></div> : <div className="proto-conversation-ended" role="status"><div><h2>{state.phase === 'upcoming' ? 'Your conversation opens at the start time' : state.phase === 'cancelled' ? 'This session was cancelled' : 'This session has ended'}</h2><p>{state.phase === 'upcoming' ? `Return on ${dateLabel} at ${timeLabel} (${timeZone}).` : state.phase === 'cancelled' ? 'No messages can be sent.' : state.answer ? 'The written answer is ready. You can still read your conversation.' : 'The conversation stays here. The written answer will appear when your mentor posts it.'}</p></div>{ended && <Button onClick={() => navigate(isMentor ? 's33' : 's8')}>{isMentor ? 'Write your answer' : 'View written answer'}</Button>}</div>}/></div>{ended && <div className="dm-product-actions"><Button intent="neutral" appearance="stroke" onClick={() => navigate(isMentor ? 's34' : 's9')}>{isMentor ? 'Draft private note' : 'View private note'}</Button></div>}</div>}
    </PublicPage></Screen>
    <Screen id="s8" title="Written answer" description="The mentor posts an explanation and can replace it until the private note is approved." refs={['#27']}><Workspace mentor={isMentor}>{!permitted ? denied : <div className="dm-product-stack"><h1 className="dm-product-heading">Your written answer</h1>{!state.answer && !ended && !isMentor ? <EmptyState title="Your written answer will appear here" description="Continue your conversation with the mentor."/> : <WrittenAnswer state={state.answer ? 'posted' : 'owed'} mentorName={mentor} body={<p style={{ whiteSpace: 'pre-wrap' }}>{state.answer}</p>} actions={canAuthor && isMentor && latest?.state !== 'approved' ? <Button onClick={() => navigate('s33')}>{state.answer ? 'Replace the answer' : 'Write your answer'}</Button> : undefined}/>}<div className="dm-product-actions"><Button intent="neutral" appearance="ghost" onClick={() => navigate('s7')}>Back to conversation</Button>{canAuthor && <Button onClick={() => navigate('s9')}>Private note</Button>}{ended && !isMentor && <Button intent="neutral" appearance="stroke" onClick={() => navigate('s18')}>{submittedReview ? 'View your mentor review' : 'Review your mentor'}</Button>}</div></div>}</Workspace></Screen>
    <Screen id="s9" title="Review the private note" description="Approve the entire version or tell the mentor what should change." refs={['#28', '#29']}><Workspace mentor={isMentor}>{!permitted ? denied : <div className="dm-product-stack">{note(latest?.state === 'approved' ? <Button onClick={() => navigate('s15')}>Read approved note</Button> : latest?.state === 'declined' ? <Button onClick={() => navigate('s10')}>View requested changes</Button> : !isMentor && latest && canAuthor ? showDecline ? <CrudForm schema={declineSchema} fields={[{ name: 'comment', label: `What should ${mentorFirst} change?`, type: 'textarea', required: true }]} endpoint={endpoint('decline')} submitLabel="Send requested changes" onCancel={() => setShowDecline(false)} onSuccess={() => { setShowDecline(false); navigate('s10'); }}/> : <><Button intent="neutral" appearance="stroke" disabled={busy} onClick={() => setShowDecline(true)}>Request changes</Button><Button disabled={busy} onClick={() => setConfirmApproval(true)}>Approve the full note</Button></> : undefined)}{confirmApproval && !isMentor && latest?.state === 'awaiting-approval' && <Card className="dm-product-panel" role="region" aria-label="Confirm note approval"><h2>Approve this entire version?</h2><p>The note stays private. After approval, this note and the written answer cannot be changed.</p><div className="dm-form-actions"><Button intent="neutral" appearance="stroke" onClick={() => setConfirmApproval(false)}>Keep reviewing</Button><WorkflowAction endpoint={endpoint('approve')} body={{}} label="Confirm approval" onSuccess={() => { setConfirmApproval(false); navigate('s15'); }}/></div></Card>}{error && <ErrorMessage message={error}/>}<VersionHistory versions={versions}/>{latest && sessionBack}</div>}</Workspace></Screen>
    <Screen id="s10" title="Requested note changes" description="The mentor revises the note; the mentee can read their feedback." refs={['#29']}><Workspace mentor={isMentor}>{!permitted ? denied : isMentor && latest?.state === 'declined' ? editor('note', true) : <div className="dm-product-stack">{note()}<VersionHistory versions={versions}/><Button onClick={() => navigate('s9')}>Back to private note</Button></div>}</Workspace></Screen>
    <Screen id="s15" title="Saved private note" description="The saved version and its actual approval state." refs={['#29']}><Workspace mentor={isMentor}>{!permitted ? denied : <div className="dm-product-stack">{note(<Button onClick={() => navigate('s9')}>View note review</Button>)}<VersionHistory versions={versions}/>{latest && sessionBack}</div>}</Workspace></Screen>
    <Screen id="s33" title="Write the answer" description="The session mentor saves a draft or posts the written answer." refs={['#27']}><Workspace mentor>{editor('answer')}</Workspace></Screen>
    <Screen id="s34" title="Draft the private note" description="The mentor records decisions and sends a version for approval." refs={['#28']}><Workspace mentor>{editor('note')}</Workspace></Screen>
    <Screen id="s35" title="Cancel the session" description="Review the fee and refund before confirming a cancellation." refs={['#24']}><Workspace mentor={isMentor}>{!permitted ? denied : <div className="dm-product-stack"><h1 className="dm-product-heading">{state.phase === 'cancelled' ? 'Session cancelled' : 'Cancel your session'}</h1>{state.phase === 'cancelled' ? <Card className="dm-product-panel"><p role="status">Your time with {counterpart} is no longer reserved.</p><dl className="dm-product-details"><div><dt>Amount paid</dt><dd>{money(sessionPrice)}</dd></div><div><dt>Refund due</dt><dd>{money(Number(state.refund))}</dd></div><div><dt>Refund status</dt><dd>{state.refund ? 'Pending confirmation' : 'No refund'}</dd></div></dl><p className="dm-product-callout">{state.refund ? 'This preview records the refund due. No payment provider was contacted and no money has been returned.' : 'The session was cancelled less than 24 hours before its start. The session fee is forfeited.'}</p>{sessionBack}</Card> : isMentor ? denied : state.phase !== 'upcoming' ? <EmptyState title="This session has already started" description="Cancellation is no longer available. You can report a problem for the operator to review." action={<Button onClick={() => navigate('s37')}>Report a problem</Button>}/> : <><CancellationSummary sessionLabel={`${duration}-minute text session with ${mentor}`} paid={money(sessionPrice)} refund={money(cancellationRefund(sessionPrice, state.hoursBefore))} consequence={state.hoursBefore >= 24 ? 'Your session starts at least 24 hours from now. You can cancel without losing the session fee. A refund remains pending until confirmed by the payment provider.' : 'Your session starts in less than 24 hours. Cancelling forfeits the full session fee.'} actions={<><Button intent="neutral" appearance="stroke" disabled={busy} onClick={() => navigate('s6')}>Keep my session</Button><Button intent="error" disabled={busy} onClick={() => void request('cancel', {})}>{busy ? 'Cancelling…' : 'Confirm cancellation'}</Button></>}/>{error && <ErrorMessage message={error}/>}</>}</div>}</Workspace></Screen>
    <Screen id="s18" title="Review your mentor" description="One rating and review after completing a session." refs={['Mentor reviews']}><Workspace>{!permitted ? denied : isMentor ? <EmptyState title="Reviews are written by the mentee" description="The mentee can review this session after it ends."/> : submittedReview ? <div className="dm-product-stack"><Card className="dm-product-panel"><MentorReviews reviews={[submittedReview]} title="Your review"/></Card><Button onClick={onViewMentor}>View mentor profile</Button></div> : ended ? <Card className="dm-product-panel"><MentorReviewForm mentorName={mentor} onSubmit={onReviewSubmit}/></Card> : <EmptyState title="Complete your session to leave a review" description={`Finish your text session with ${mentorFirst} before sharing your review.`} action={sessionBack}/>}</Workspace></Screen>
    <Screen id="s16" title="Restricted access" description="Only session participants can read their conversation and notes." refs={['#14']}><Workspace><AccessStatus state="forbidden" actions={<Button onClick={onViewMentor}>Go to the public mentor profile</Button>}/></Workspace></Screen>
  </>;
}
