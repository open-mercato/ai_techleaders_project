import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { AuthContext, useAuthController } from './auth-context';
import { authDemo, authHandlers } from './auth-runtime';
import { operatorDemo, operatorHandlers } from './operator-runtime';
import { OperatorDemoControls, OperatorScreens } from './OperatorScreens';
import { mentorDemo } from './mentor-runtime';
import { INITIAL_SESSION, type ConfirmedSession } from './session-view-model';
import { navigate } from './navigation';
vi.mock('./navigation',()=>({navigate:vi.fn()}));
import { sessionDemo } from './session-runtime';
// Exercise each panel's authorization guard independently of the outer screen guard.
vi.mock('./Frame', async importOriginal => {
 const actual=await importOriginal<typeof import('./Frame')>();
 return {...actual,Screen:({title,children}:{title:string;children:React.ReactNode})=><section aria-label={title}>{children}</section>};
});
const server=setupServer(...authHandlers,...operatorHandlers);
function Harness({session=null}:{session?:ConfirmedSession|null}) {const auth=useAuthController(false);return <AuthContext.Provider value={auth}><OperatorDemoControls/><OperatorScreens session={session}/></AuthContext.Provider>;}
const area=(title:string)=>within(screen.getByRole('region',{name:title}));
const refresh=()=>act(()=>{document.dispatchEvent(new CustomEvent('devmentor:operator-result'));});
beforeAll(()=>server.listen({onUnhandledRequest:'error'}));
beforeEach(()=>{authDemo.reset();operatorDemo.reset();mentorDemo.reset();sessionDemo.reset();history.replaceState(null,'','#s30');});
afterEach(()=>{cleanup();server.resetHandlers();});afterAll(()=>server.close());
it('hides all operator data from a signed-out or mentee account',()=>{
 const result=render(<Harness/>);expect(screen.queryByText('mentor1@example.test')).toBeNull();expect(screen.queryByRole('button',{name:'Save price settings'})).toBeNull();result.unmount();
 authDemo.github('jordan','success');render(<Harness/>);expect(screen.queryByText('mentor1@example.test')).toBeNull();expect(screen.queryByText('DM-1042')).toBeNull();
});
it('creates an invitation after failure without losing values and displays empty, full and stopped batches',async()=>{
 authDemo.github('sam','success');render(<Harness/>);const page=area('Mentor invitations');
 fireEvent.change(page.getByLabelText(/^Engineer email/),{target:{value:'new@example.test'}});fireEvent.change(page.getByLabelText(/^Primary technology/),{target:{value:'React'}});
 fireEvent.click(screen.getByLabelText('Fail the next operator request'));fireEvent.click(page.getByRole('button',{name:'Create invitation'}));
 await waitFor(()=>expect(page.getByText(/The request failed/)).toBeTruthy());expect((page.getByLabelText(/^Engineer email/) as HTMLInputElement).value).toBe('new@example.test');
 fireEvent.click(page.getByRole('button',{name:'Create invitation'}));await waitFor(()=>expect(page.getByText('new@example.test')).toBeTruthy());expect(page.getByText('5 of 20')).toBeTruthy();
 fireEvent.change(screen.getByLabelText('Invitation batch scenario'),{target:{value:'empty'}});expect(page.getByText('No invitations in this batch')).toBeTruthy();
 fireEvent.change(screen.getByLabelText('Invitation batch scenario'),{target:{value:'full'}});fireEvent.click(page.getByRole('button',{name:'Open next batch'}));await waitFor(()=>expect(page.getByRole('heading',{name:'Batch 2'})).toBeTruthy());
 fireEvent.change(page.getByLabelText('Batch'),{target:{value:'1'}});expect(page.getByText('Choose the current batch to create an invitation.')).toBeTruthy();
 fireEvent.change(screen.getByLabelText('Invitation batch scenario'),{target:{value:'stopped'}});expect(page.getByRole('alert').textContent).toContain('Invitations are stopped');expect(page.queryByRole('button',{name:'Create invitation'})).toBeNull();
});
it('validates settings, retains failed values and flags existing prices after a successful save',async()=>{
 authDemo.github('sam','success');render(<Harness/>);const page=area('Platform price settings');
 fireEvent.change(page.getByLabelText(/^25-minute minimum/),{target:{value:'700'}});fireEvent.click(page.getByRole('button',{name:'Save price settings'}));await waitFor(()=>expect(page.getByText('Maximum must be at least the minimum.')).toBeTruthy());
 fireEvent.change(page.getByLabelText(/^25-minute minimum/),{target:{value:'300'}});operatorDemo.setFailure(true);fireEvent.click(page.getByRole('button',{name:'Save price settings'}));await waitFor(()=>expect(page.getByText(/The request failed/)).toBeTruthy());expect((page.getByLabelText(/^25-minute minimum/) as HTMLInputElement).value).toBe('300');
 fireEvent.click(page.getByRole('button',{name:'Save price settings'}));await waitFor(()=>expect(page.getByText('Settings saved. Existing mentor prices and bookings were kept.')).toBeTruthy());expect(page.getByText('Alex Laurent')).toBeTruthy();expect(mentorDemo.getPublic('alex')!.prices[25]).toBe(180);
});
it('records an explained outcome and preserves the draft on failure, with an empty open list afterwards',async()=>{
 authDemo.github('sam','success');render(<Harness/>);const page=area('Operator disputes');fireEvent.click(page.getByRole('button',{name:'Review DM-1042'}));
 fireEvent.change(page.getByLabelText(/^Outcome/),{target:{value:'manual_refund'}});fireEvent.change(page.getByLabelText(/^Explanation for both participants/),{target:{value:'Refund completed by the founder in Stripe.'}});operatorDemo.setFailure(true);fireEvent.click(page.getByRole('button',{name:'Record outcome'}));
 await waitFor(()=>expect(page.getByText(/The request failed/)).toBeTruthy());expect((page.getByLabelText(/^Explanation for both participants/) as HTMLTextAreaElement).value).toBe('Refund completed by the founder in Stripe.');
 fireEvent.click(page.getByRole('button',{name:'Record outcome'}));await waitFor(()=>expect(page.getByText(/Manual refund recorded./)).toBeTruthy());expect(page.queryByRole('button',{name:'Record outcome'})).toBeNull();
 fireEvent.change(page.getByLabelText('Dispute status'),{target:{value:'open'}});expect(page.getByText('No disputes in this view')).toBeTruthy();fireEvent.change(page.getByLabelText('Dispute status'),{target:{value:'resolved'}});expect(page.getByText(/Manual refund recorded./)).toBeTruthy();
});
it('lets a participant report a held-session concern and read the recorded outcome',async()=>{
 authDemo.github('jordan','success');const booking={...INITIAL_SESSION,slot:{id:'concern',start:'2026-09-09T12:00:00Z'}};sessionDemo.ensure(booking);sessionDemo.preview(booking,'ended',0);render(<Harness session={booking}/>);const page=area('Report a session concern');
 fireEvent.change(page.getByLabelText(/^What happened/),{target:{value:'The answer leaves out migrating the callers.'}});fireEvent.click(page.getByRole('button',{name:'Send concern to operator'}));await waitFor(()=>expect(page.getByText('Your concern is waiting for operator review.')).toBeTruthy());
 operatorDemo.resolve({id:'sam',displayName:'Sam',email:'sam@example.test',roles:['operator']},{id:'DM-1043',outcome:'no_refund',note:'The mentor will send a follow-up example.'});refresh();expect(page.getByText('No refund')).toBeTruthy();expect(page.getByText('The mentor will send a follow-up example.')).toBeTruthy();
});

it('supports task navigation and binds invitation previews to the selected recipient',async()=>{
 authDemo.github('sam','success');render(<Harness/>);const page=area('Mentor invitations');
 for(const [label,id] of [['Invitations','s30'],['Price settings','s31'],['Disputes','s32']]){fireEvent.click(within(page.getByRole('navigation',{name:'Operator tasks'})).getByRole('button',{name:label}));expect(navigate).toHaveBeenLastCalledWith(id);}
 fireEvent.click(page.getByRole('button',{name:'Preview invitation for mentor4@example.test'}));expect(operatorDemo.getSelectedInvitation()?.email).toBe('mentor4@example.test');expect(navigate).toHaveBeenLastCalledWith('s26');
 fireEvent.change(page.getByLabelText(/^Engineer email/),{target:{value:'another@example.test'}});fireEvent.change(page.getByLabelText(/^Primary technology/),{target:{value:'React'}});fireEvent.click(page.getByRole('button',{name:'Create invitation'}));await waitFor(()=>expect(page.getByRole('button',{name:'Preview the invitation'})).toBeTruthy());fireEvent.click(page.getByRole('button',{name:'Preview the invitation'}));expect(operatorDemo.getSelectedInvitation()?.email).toBe('another@example.test');
});
it('retains a full batch after failed opening and falls back when the selected batch disappears',async()=>{
 authDemo.github('sam','success');operatorDemo.setBatchPreview('full');render(<Harness/>);const page=area('Mentor invitations');operatorDemo.setFailure(true);
 const button=page.getByRole('button',{name:'Open next batch'});act(()=>{fireEvent.click(button);fireEvent.click(button);});expect((page.getByRole('button',{name:'Opening…'}) as HTMLButtonElement).disabled).toBe(true);await waitFor(()=>expect(page.getByText(/The request failed/)).toBeTruthy());expect(page.getByRole('heading',{name:'Batch 1'})).toBeTruthy();
 fireEvent.click(page.getByRole('button',{name:'Open next batch'}));await waitFor(()=>expect(page.getByRole('heading',{name:'Batch 2'})).toBeTruthy());fireEvent.change(screen.getByLabelText('Invitation batch scenario'),{target:{value:'active'}});expect(page.getByRole('heading',{name:'Batch 1'})).toBeTruthy();
});
it('renders a no-refund decision and both participant outcomes without private notes',()=>{
 authDemo.github('sam','success');operatorDemo.resolve(authDemo.getSession(),{id:'DM-1042',outcome:'no_refund',note:'The agreed deliverable was provided.'});const result=render(<Harness session={INITIAL_SESSION}/>);expect(area('Operator disputes').getByText('No refund. The agreed deliverable was provided.')).toBeTruthy();result.unmount();
 operatorDemo.reset();operatorDemo.resolve(authDemo.getSession(),{id:'DM-1042',outcome:'manual_refund',note:'Refund completed externally.'});authDemo.github('jordan','success');render(<Harness session={INITIAL_SESSION}/>);const page=area('Report a session concern');expect(page.getByText('Manual refund recorded')).toBeTruthy();fireEvent.click(page.getByRole('button',{name:'Back to session'}));expect(navigate).toHaveBeenLastCalledWith('s6');
});
it('offers cancellation of an unsubmitted concern and blocks reporting before the session',()=>{
 authDemo.github('jordan','success');const booking={...INITIAL_SESSION,bookingId:'new-concern'};sessionDemo.ensure(booking);let result=render(<Harness session={booking}/>);expect(area('Report a session concern').getByText('You can report a concern after the session starts.')).toBeTruthy();result.unmount();
 sessionDemo.preview(booking,'open',0);result=render(<Harness session={booking}/>);fireEvent.click(area('Report a session concern').getByRole('button',{name:'Cancel'}));expect(navigate).toHaveBeenLastCalledWith('s6');result.unmount();
 render(<OperatorScreens session={booking}/>);expect(area('Report a session concern').getByText('You can report a concern after the session starts.')).toBeTruthy();
});
it('keeps the armed failure visible across batch scenario changes until a request consumes it',async()=>{
 authDemo.github('sam','success');render(<Harness/>);const page=area('Mentor invitations');const box=()=>screen.getByLabelText('Fail the next operator request') as HTMLInputElement;
 fireEvent.click(box());fireEvent.change(screen.getByLabelText('Invitation batch scenario'),{target:{value:'full'}});fireEvent.change(screen.getByLabelText('Invitation batch scenario'),{target:{value:'active'}});
 expect(box().checked).toBe(true);expect(operatorDemo.getFailure()).toBe(true);
 fireEvent.change(page.getByLabelText(/^Engineer email/),{target:{value:'armed@example.test'}});fireEvent.change(page.getByLabelText(/^Primary technology/),{target:{value:'React'}});fireEvent.click(page.getByRole('button',{name:'Create invitation'}));
 await waitFor(()=>expect(page.getByText(/The request failed/)).toBeTruthy());expect(box().checked).toBe(false);expect(operatorDemo.getFailure()).toBe(false);
 fireEvent.click(box());expect(box().checked).toBe(true);fireEvent.click(box());expect(box().checked).toBe(false);expect(operatorDemo.getFailure()).toBe(false);
});
