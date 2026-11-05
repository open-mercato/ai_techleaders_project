import type { DemoUser } from './auth-model';
import type { SessionState } from './session-model';
import { sessionForUser, sessionKey, type ConfirmedSession } from './session-view-model';
export type ActivityItem = { id:string; title:string; description:string; href:string };
export function sessionActivity(booking:ConfirmedSession,user:DemoUser|null,state:SessionState):ActivityItem[] {
  if (!sessionForUser(booking,user)) return [];
  const key=sessionKey(booking);
  const mentor=user!.id===booking.mentorId;
  const items:ActivityItem[]=[{id:`${key}-booked`,title:'Booking confirmed',description:`${booking.duration}-minute text session with ${mentor?booking.buyerName:booking.mentorName}.`,href:'#s6'}];
  if (state.phase==='cancelled') return [...items,{id:`${key}-cancelled`,title:'Session cancelled',description:state.refund ? 'A full refund has been requested. Payment-provider confirmation is still pending.' : 'This cancellation is within 24 hours of the session. The fee is not refunded.',href:mentor?'#s6':'#s35'}];
  if (state.phase==='ended') items.push({id:`${key}-ended`,title:'Text session ended',description:mentor?'Write the answer and private note for your mentee.':'You can return to your conversation while the mentor prepares the written answer.',href:mentor?'#s33':'#s8'});
  if (state.answer) items.push({id:`${key}-answer`,title:'Written answer ready',description:'The answer is available to both session participants.',href:'#s8'});
  const note=state.notes[0];
  if (note) items.push({id:`${key}-note-${note.version}-${note.state}`,title:note.state==='approved'?'Private note approved':note.state==='declined'?'Changes requested':'Private note ready for review',description:`Version ${note.version}. This note stays private.`,href:note.state==='declined'?'#s10':'#s9'});
  return items.reverse();
}
export function sessionAmounts(booking:ConfirmedSession) {
  const rate=booking.platformFeePercent ?? 20;
  const fee=Math.round(booking.price*rate)/100;
  return {gross:booking.price,fee,net:Math.round((booking.price-fee)*100)/100,rate};
}
