import React, { type ReactElement } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { BookingScreensProps } from './BookingScreens';
import type { SessionScreens } from './SessionScreens';
import type { MentorScreens, MentorDemoControls } from './MentorScreens';
import type { MentorCatalogueScreen } from './MentorCatalogueScreen';
import type { MentorProfileScreen } from './MentorProfileScreen';
import type { LandingScreen } from './LandingScreen';
import { authDemo } from './auth-runtime';
import { mentorDemo } from './mentor-runtime';
import { operatorDemo } from './operator-runtime';
import { sessionDemo } from './session-runtime';
import { DEMO_PASSWORD } from './auth-model';
import { INITIAL_SESSION, sessionKey } from './session-view-model';
import { apiCallOrThrow } from '@devmentor/ui/backend';
import { navigate } from './navigation';
import { setupServer } from 'msw/node';
import type { RequestHandler } from 'msw';

const harness = vi.hoisted(() => ({ props: {} as Record<string, unknown>, render: vi.fn(), start: vi.fn().mockResolvedValue(undefined), handlers: [] as unknown[], screen: 's17' }));
vi.mock('react-dom/client', () => ({ createRoot: () => ({ render: harness.render }) }));
vi.mock('msw/browser', () => ({ setupWorker: (...handlers: unknown[]) => { harness.handlers = handlers; return { start: harness.start }; } }));
vi.mock('./comments.js', () => ({}));
vi.mock('./prototype.js', () => ({}));
vi.mock('./navigation', () => ({ navigate: vi.fn() }));
vi.mock('@devmentor/ui/backend', async importOriginal => ({ ...await importOriginal<object>(), apiCallOrThrow: vi.fn().mockResolvedValue({}) }));
vi.mock('./auth-context', async importOriginal => ({ ...await importOriginal<object>(), useAuthController: (_selected: boolean, confirmed: boolean) => ({ user: authDemo.getSession(), screen: harness.screen, hasSession: confirmed }) }));
vi.mock('./BookingScreens', () => ({ BookingScreens: (props: unknown) => { harness.props.booking = props; return null; } }));
vi.mock('./SessionScreens', () => ({ SessionScreens: (props: unknown) => { harness.props.session = props; return null; }, SessionDemoControls: () => <span>Session controls</span> }));
vi.mock('./MentorScreens', () => ({ MentorScreens: (props: unknown) => { harness.props.mentor = props; return null; }, MentorDemoControls: (props: unknown) => { harness.props.mentorControls = props; return <span>Mentor controls</span>; } }));
vi.mock('./AuthScreens', () => ({ AuthScreens: () => null, AuthDemoControls: () => <span>Account controls</span> }));
vi.mock('./OperatorScreens', () => ({ OperatorScreens: (props: unknown) => { harness.props.operator = props; return null; }, OperatorDemoControls: () => <span>Operator controls</span> }));
vi.mock('./NotificationScreen', () => ({ NotificationScreen: (props: unknown) => { harness.props.notification = props; return null; } }));
vi.mock('./LandingScreen', () => ({ LandingScreen: (props: unknown) => { harness.props.landing = props; return null; } }));
vi.mock('./MentorCatalogueScreen', () => ({ MentorCatalogueScreen: (props: unknown) => { harness.props.catalogue = props; return null; } }));
vi.mock('./MentorProfileScreen', () => ({ MentorProfileScreen: (props: unknown) => { harness.props.profile = props; return null; } }));
const booking = () => harness.props.booking as BookingScreensProps;
const session = () => harness.props.session as Parameters<typeof SessionScreens>[0];
const profile = () => harness.props.profile as Parameters<typeof MentorProfileScreen>[0];
const catalogue = () => harness.props.catalogue as Parameters<typeof MentorCatalogueScreen>[0];
const mentor = () => harness.props.mentor as Parameters<typeof MentorScreens>[0];
const controls = () => harness.props.mentorControls as Parameters<typeof MentorDemoControls>[0];
let element: ReactElement;
beforeAll(async () => {
 document.body.innerHTML = '<div id="root"></div>';
 window.__DEVMENTOR_PROTOTYPE_START__ = vi.fn().mockReturnValue(true);
 await import('./main');
 await waitFor(() => expect(harness.render).toHaveBeenCalled());
 element = harness.render.mock.calls[0][0];
});
beforeEach(() => {
 authDemo.reset(); mentorDemo.reset(); operatorDemo.reset(); sessionDemo.reset();
 harness.props = {}; harness.screen = 's17';
 history.replaceState(null, '', '/');
 vi.mocked(navigate).mockClear(); vi.mocked(apiCallOrThrow).mockReset().mockResolvedValue({});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
function mount() { const view = render(React.cloneElement(element)); return () => view.rerender(React.cloneElement(element)); }
function login(who = 'jordan') { authDemo.login({ email: `${who}@example.test`, password: DEMO_PASSWORD }); }
function chooseTime() { const slot = booking().slots.find(item => !item.blockedReason)!; act(() => booking().onSelect(slot.id)); return slot; }

it('starts the local worker and echoes a saved review through its local handler', async () => {
 expect(window.__DEVMENTOR_PROTOTYPE_START__).toHaveBeenCalled();
 const server = setupServer(...harness.handlers as RequestHandler[]); server.listen();
 try { const response = await fetch(`${location.origin}/prototype-api/devmentor-journey/save`, {method:'POST',body:JSON.stringify({rating:5})}); expect(await response.json()).toEqual({ok:true,data:{rating:5}}); } finally { server.close(); }
});
it('keeps selected mentor, time, duration and timezone together through booking and account changes', () => {
 login(); const refresh = mount();
 act(() => catalogue().onFullProfile!('maya-patel'));
 expect(profile().profile?.displayName).toBe('Maya Patel');
 const slot = chooseTime();
 act(() => { booking().onDuration(50); booking().onTimeZone('UTC'); });
 expect(booking().selected?.id).toBe(slot.id); expect(booking().duration).toBe(50); expect(booking().timeZone).toBe('UTC');
 const quoted = booking().prices[50];
 act(() => booking().onOutcome('confirmed'));
 expect(navigate).toHaveBeenLastCalledWith('s6');
 expect(session().session).toMatchObject({mentorId:'maya-patel',buyerId:'jordan',duration:50,price:quoted,platformFeePercent:20});
 expect(session().session?.bookingId).toBeTruthy();
 expect(mentorDemo.getPublic('maya-patel')!.slots.find(item=>item.id===slot.id)?.blockedReason).toBeTruthy();
 expect(session().sessions).toHaveLength(1);
 act(() => session().onSelectSession!(INITIAL_SESSION));
 expect(session().session?.mentorId).toBe('alex');
 act(() => session().onViewMentor!()); expect(profile().profile?.ownerId).toBe('alex');
 login('alex'); refresh(); expect(mentor().profile?.ownerId).toBe('alex'); expect(session().sessions).toHaveLength(0);
 authDemo.expire(); refresh(); expect(session().hasBooking).toBe(false); expect(harness.props.operator).toEqual({session:null});
});
it('retains selection on payment failure but clears conflicted or expired slots', () => {
 login(); mount(); const selected = chooseTime();
 act(() => booking().onOutcome('failed')); expect(navigate).toHaveBeenLastCalledWith('s5'); expect(booking().selected?.id).toBe(selected.id);
 act(() => booking().onOutcome('slot-taken')); expect(booking().conflict).toBe('slot-taken'); expect(booking().selected).toBeNull();
 act(() => booking().onOutcome('slot-taken')); expect(navigate).toHaveBeenLastCalledWith('s13');
 chooseTime(); act(() => booking().onOutcome('expired')); expect(booking().conflict).toBe('expired'); expect(booking().selected).toBeNull();
 act(() => booking().onOutcome('confirmed')); expect(session().session).toEqual(INITIAL_SESSION);
});
it('refuses a time taken between selection and confirmation', () => {
 login(); mount(); chooseTime();
 vi.spyOn(mentorDemo,'bookSlot').mockReturnValueOnce({ok:false,error:{code:'slot_booked',message:'Taken'}});
 act(() => booking().onOutcome('confirmed')); expect(booking().conflict).toBe('slot-taken'); expect(booking().selected).toBeNull(); expect(session().session).toEqual(INITIAL_SESSION);
});
it('does not invent a booking for a signed-out visitor or unknown mentor', () => {
 mount(); chooseTime(); act(() => booking().onOutcome('confirmed')); expect(session().hasBooking).toBe(false);
 act(() => catalogue().onFullProfile!('missing')); expect(profile().bookable).toBe(false); expect(booking().slots).toEqual([]); expect(booking().prices).toEqual({25:0,50:0});
});
it('opens deep-linked profiles and handles incomplete prices', () => {
 history.replaceState(null,'','/?mentor=maya-patel');
 const original = mentorDemo.getPublic.bind(mentorDemo);
 vi.spyOn(mentorDemo,'getPublic').mockImplementation(id => { const p = original(id); return p ? {...p,prices:{25:null,50:null}} : null; });
 mount(); expect(profile().profile?.ownerId).toBe('maya-patel'); expect(profile().bookable).toBe(false); expect(booking().slots).toEqual([]);
});
it('updates catalogue and price bounds after mentor and operator saves', () => {
 login('alex'); mount();
 const sync=vi.spyOn(operatorDemo,'syncMentors'); const bounds=vi.spyOn(mentorDemo,'setPriceBounds');
 act(()=>document.dispatchEvent(new CustomEvent('devmentor:mentor-result'))); expect(sync).toHaveBeenCalled();
 act(()=>document.dispatchEvent(new CustomEvent('devmentor:operator-result'))); expect(bounds).toHaveBeenCalledWith(operatorDemo.getSettings());
 act(()=>(harness.props.landing as Parameters<typeof LandingScreen>[0]).onMeetMentor!()); expect(navigate).toHaveBeenLastCalledWith('s1');
});
it('offers working preview, theme and failure controls', () => {
 mount(); fireEvent.change(screen.getByRole('combobox',{name:'Preview screen'}),{target:{value:'s19'}}); expect(navigate).toHaveBeenCalledWith('s19');
 for (const name of ['Auth scenarios','Mentor scenarios','Session and operator scenarios']) fireEvent.click(screen.getByRole('button',{name}));
 expect(screen.getByText('Account controls')).toBeTruthy(); expect(screen.getByText('Session controls')).toBeTruthy(); expect(screen.getByText('Operator controls')).toBeTruthy();
 act(()=>controls().onModeChange('expired')); expect(mentor().invitationMode).toBe('expired');
 act(()=>controls().onFailChange(true)); expect(controls().failNext).toBe(true);
 fireEvent.click(screen.getByRole('button',{name:'Use dark theme'})); expect(document.documentElement.classList.contains('dark')).toBe(true);
 fireEvent.click(screen.getByRole('button',{name:'Use light theme'})); expect(document.documentElement.classList.contains('dark')).toBe(false);
 fireEvent.click(screen.getByRole('button',{name:'Review tools'})); expect(document.body.classList.contains('proto-review-tools')).toBe(true);
 for (const name of ['Auth scenarios','Mentor scenarios','Session and operator scenarios','Review tools']) fireEvent.click(screen.getByRole('button',{name}));
 expect(screen.queryByText('Session controls')).toBeNull(); expect(document.body.classList.contains('proto-review-tools')).toBe(false);
});
it('accepts a review only from the owning mentee after the session and updates the mentor aggregate', async () => {
 login(); const refresh=mount(); const values={rating:5 as const,text:'The example clarified the response type and the migration.'};
 await expect(session().onReviewSubmit(values)).rejects.toThrow('Only the mentee');
 sessionDemo.preview(INITIAL_SESSION,'ended',0);
 await act(()=>session().onReviewSubmit(values)); expect(session().submittedReview?.rating).toBe(5); expect(profile().reviews[0].text).toBe(values.text);
 const before = profile().reviews.length;
 await act(()=>session().onReviewSubmit({...values,rating:4})); expect(profile().reviews).toHaveLength(before);
 login('alex'); refresh(); await expect(session().onReviewSubmit(values)).rejects.toThrow('Only the mentee');
 authDemo.expire(); refresh(); await expect(session().onReviewSubmit(values)).rejects.toThrow('Only the mentee');
});
it('discards review results after an account switch and preserves review state on network error', async () => {
 login(); mount(); sessionDemo.preview(INITIAL_SESSION,'ended',0);
 vi.mocked(apiCallOrThrow).mockRejectedValueOnce(new Error('Unavailable'));
 await expect(session().onReviewSubmit({rating:5,text:'Specific useful advice.'})).rejects.toThrow('Unavailable'); expect(session().submittedReview).toBeNull();
 vi.mocked(apiCallOrThrow).mockImplementationOnce(async()=>{authDemo.expire();return {};});
 await expect(session().onReviewSubmit({rating:5,text:'Specific useful advice.'})).rejects.toThrow('Sign in again'); expect(session().submittedReview).toBeNull();
});
it('keeps reviews and confirmed sessions associated with a second mentor', async () => {
 login(); mount(); act(()=>catalogue().onFullProfile!('maya-patel')); chooseTime(); act(()=>booking().onOutcome('confirmed'));
 sessionDemo.preview(session().session!,'ended',0); await act(()=>session().onReviewSubmit({rating:5,text:'Helpful review of my React state.'}));
 expect(profile().reviews).toHaveLength(1); expect(session().submittedReview?.id).toBe(sessionKey(session().session!));
});
it('shows a recovery message if the local worker cannot start', async () => {
 cleanup(); harness.start.mockRejectedValueOnce(new Error('worker unavailable')); vi.resetModules();
 document.body.innerHTML='<div id="root"></div>'; await import('./main');
 await waitFor(()=>expect(screen.getByRole('alert').textContent).toContain('Reload this page from the Storybook localhost server.'));
});
