import { useState, useSyncExternalStore } from 'react';
import { Button, Card, NotificationItem, PayoutStatus } from '@devmentor/ui';
import { EmptyState } from '@devmentor/ui/backend';
import { Screen, Workspace } from './Frame';
import { useAuth } from './auth-context';
import { sessionActivity, sessionAmounts } from './activity-model';
import { sessionDemo } from './session-runtime';
import type { ConfirmedSession } from './session-view-model';
const money=(amount:number)=>new Intl.NumberFormat('en-GB',{style:'currency',currency:'PLN',minimumFractionDigits:0,maximumFractionDigits:2}).format(amount);
import { navigate } from './navigation';

export function NotificationScreen({session,hasBooking,connectEnabled}:{session:ConfirmedSession;hasBooking:boolean;connectEnabled:boolean}) {
  const auth=useAuth();
  const state=useSyncExternalStore(sessionDemo.subscribe,()=>sessionDemo.ensure(session));
  const [read,setRead]=useState<Record<string,boolean>>({});
  const user=auth?.user??null;
  const items=hasBooking?sessionActivity(session,user,state):[];
  const isMentor=user?.id===session.mentorId;
  const amounts=sessionAmounts(session);
  const cancelled=state.phase==='cancelled';
  const eligible=state.phase==='ended'&&connectEnabled;
  return <Screen id="s36" title="Notifications and payment details" description="Session updates and the payment breakdown for this booking." refs={['#23','#24','#25']} note="Read state and payout eligibility are local simulations. No email, refund or transfer is sent.">
    <Workspace><div className="dm-product-stack">
      <header><span className="dm-product-eyebrow">Your workspace</span><h1 className="dm-product-heading">Notifications</h1><p className="dm-product-muted">Follow the updates for your selected session.</p></header>
      {!items.length?<EmptyState title="You're all caught up" description="Your booking and session updates will appear here." action={<Button onClick={()=>navigate('s19')}>Browse mentors</Button>}/>:<>
        <div className="dm-product-actions"><Button intent="neutral" appearance="stroke" onClick={()=>setRead(current=>({...current,...Object.fromEntries(items.map(item=>[`${user!.id}-${item.id}`,true]))}))}>Mark all as read</Button><Button onClick={()=>navigate('s6')}>Open my session</Button></div>
        <Card className="dm-product-panel">{items.map(item=><NotificationItem key={item.id} {...item} createdAt={session.slot.start} timeLabel="Local session update" read={!!read[`${user!.id}-${item.id}`]} onMarkRead={()=>setRead(current=>({...current,[`${user!.id}-${item.id}`]:true}))}/>)}</Card>
        {isMentor ? cancelled?<Card className="dm-product-panel"><h2 className="dm-product-heading">Cancelled session</h2><p>No mentor payout is scheduled for this session.</p><p>{state.refund?'Full refund requested. Provider confirmation is pending.':'The late cancellation is recorded. No transfer is simulated.'}</p></Card>:<PayoutStatus state={eligible?'scheduled':'held'} gross={money(amounts.gross)} fee={`${money(amounts.fee)} (${amounts.rate}%)`} net={money(amounts.net)} detail={eligible?'Eligible for payout after the held session. This local preview does not transfer money.':state.phase!=='ended'?'The mentor share is held until the session has taken place.':'Finish your payout setup before the mentor share can be scheduled.'} actions={!connectEnabled&&<Button onClick={()=>navigate('s28')}>Open payout settings</Button>}/>:<Card className="dm-product-panel"><h2 className="dm-product-heading">Payment details</h2><dl className="dm-product-details"><div><dt>Paid for the session</dt><dd>{money(amounts.gross)}</dd></div><div><dt>Refund requested</dt><dd>{money(state.refund??0)}</dd></div></dl><p className="dm-product-muted">{state.refund?'Refund confirmation is pending.':'The original booking price stays the same when mentor prices change.'}</p></Card>}
      </>}
    </div></Workspace>
  </Screen>;
}
