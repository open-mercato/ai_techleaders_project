import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach,afterEach,expect,it,vi } from 'vitest';
import type { ReactNode } from 'react';
import { NotificationScreen } from './NotificationScreen';
import { sessionDemo } from './session-runtime';
import { INITIAL_SESSION,sessionKey } from './session-view-model';
import { DEMO_ACCOUNTS } from './auth-model';
import { useAuth } from './auth-context';
import type { AuthFlow } from './auth-context';
import { navigate } from './navigation';
vi.mock('./auth-context',()=>({useAuth:vi.fn()}));
vi.mock('./navigation',()=>({navigate:vi.fn()}));
vi.mock('./Frame',()=>({Screen:({children}:{children:ReactNode})=><>{children}</>,Workspace:({children}:{children:ReactNode})=><>{children}</>}));
const jordan=DEMO_ACCOUNTS[0],alex=DEMO_ACCOUNTS[1];
function user(value:typeof jordan|null) {vi.mocked(useAuth).mockReturnValue(value?{user:value} as unknown as AuthFlow:null);}
beforeEach(()=>{sessionDemo.reset();vi.clearAllMocks();user(jordan);});
afterEach(cleanup);
it('shows empty notifications without a booking or account',()=>{
 user(null);const {rerender}=render(<NotificationScreen session={INITIAL_SESSION} hasBooking={false} connectEnabled={false}/>);
 fireEvent.click(screen.getByRole('button',{name:'Browse mentors'}));expect(navigate).toHaveBeenCalledWith('s19');
 user(jordan);rerender(<NotificationScreen session={INITIAL_SESSION} hasBooking={false} connectEnabled={false}/>);
 expect(screen.getByText("You're all caught up")).toBeTruthy();
});
it('marks notifications read per account and preserves booked payment details',()=>{
 const {rerender}=render(<NotificationScreen session={INITIAL_SESSION} hasBooking connectEnabled={false}/>);
 expect(screen.getByText('Unread')).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Mark as read'}));expect(screen.getByText('Read')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Open my session'}));expect(navigate).toHaveBeenCalledWith('s6');
 user(alex);rerender(<NotificationScreen session={INITIAL_SESSION} hasBooking connectEnabled={false}/>);
 expect(screen.getByText('Unread')).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Mark all as read'}));expect(screen.getByText('Read')).toBeTruthy();
 expect(screen.getByText('The mentor share is held until the session has taken place.')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Open payout settings'}));expect(navigate).toHaveBeenCalledWith('s28');
 act(()=>sessionDemo.preview(INITIAL_SESSION,'ended',-1));
 expect(screen.getByText('Finish your payout setup before the mentor share can be scheduled.')).toBeTruthy();
 rerender(<NotificationScreen session={INITIAL_SESSION} hasBooking connectEnabled/>);
 expect(screen.getByText('Scheduled')).toBeTruthy();
});
it.each([48,2])('shows cancellation consequences to both parties at %s hours',hours=>{
 sessionDemo.preview(INITIAL_SESSION,'upcoming',hours);
 sessionDemo.act(sessionKey(INITIAL_SESSION),jordan,'cancel',{});
 const {rerender}=render(<NotificationScreen session={INITIAL_SESSION} hasBooking connectEnabled={false}/>);
 expect(screen.getByText(hours===48?'Refund confirmation is pending.':'The original booking price stays the same when mentor prices change.')).toBeTruthy();
 user(alex);rerender(<NotificationScreen session={INITIAL_SESSION} hasBooking connectEnabled={false}/>);
 expect(screen.getByRole('heading',{name:'Cancelled session'})).toBeTruthy();
 expect(screen.getByText(hours===48?'Full refund requested. Provider confirmation is pending.':'The late cancellation is recorded. No transfer is simulated.')).toBeTruthy();
});
