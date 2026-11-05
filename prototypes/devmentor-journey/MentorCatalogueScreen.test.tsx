import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LandingScreen } from './LandingScreen';
import { MentorCatalogueScreen } from './MentorCatalogueScreen';
import { MentorProfileScreen } from './MentorProfileScreen';
import { DEMO_NOW } from './flow';
import { getPrototypeMentors, synchronizeMentors } from './mentors';
import { navigate } from './navigation';
import { INITIAL_REVIEWS } from './reviews';
import { createMentorDemo } from './mentor-model';
import { AuthContext, useAuthController } from './auth-context';
import { authDemo } from './auth-runtime';
import { DEMO_ACCOUNTS } from './auth-model';

vi.mock('./navigation', () => ({ navigate: vi.fn(), scrollToSection: vi.fn() }));
beforeEach(() => { vi.mocked(navigate).mockReset(); });
afterEach(cleanup);

const now = new Date(DEMO_NOW).toISOString();
const prices = { 25: 180, 50: 320 };

it('opens each selected mentor’s own details and returns focus to the clicked card', async () => {
  const mentors = getPrototypeMentors(prices, INITIAL_REVIEWS);
  render(<MentorCatalogueScreen mentors={mentors} now={now} />);
  for (const mentor of mentors) {
    const trigger = screen.getByRole('button', { name: `View ${mentor.name}'s profile` });
    // Pointer activation must restore focus even when the browser does not focus buttons on click.
    fireEvent.click(trigger);
    const dialog = within(await screen.findByRole('dialog', { name: mentor.name }));
    const title = dialog.getByRole('heading', { name: mentor.name });
    expect(document.activeElement).toBe(title);
    const details = dialog.getByRole('region', { name: `${mentor.name} profile details` });
    expect(details.tabIndex).toBe(0);
    details.focus();
    expect(document.activeElement).toBe(details);
    expect(dialog.getByText(mentor.bio[0])).toBeTruthy();
    expect(dialog.getByText(mentor.languages.join(', '))).toBeTruthy();
    expect(dialog.getByText(mentor.timeZone, { exact: true })).toBeTruthy();
    expect(dialog.getByText(`25 minutes: PLN ${mentor.price25}`)).toBeTruthy();
    expect(dialog.getByText(`50 minutes: PLN ${mentor.price50}`)).toBeTruthy();
    expect(dialog.getByRole('button', { name: 'View full profile' })).toBeTruthy();
    if (!mentor.availableSlots.length) expect(dialog.getByText('No times are published at the moment.')).toBeTruthy();
    fireEvent.click(dialog.getByRole('button', { name: 'Back to results' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(trigger);
  }
  expect(navigate).not.toHaveBeenCalled();
});

it('keeps a filtered result and its query after Escape or the close button', async () => {
  render(<MentorCatalogueScreen mentors={getPrototypeMentors(prices, INITIAL_REVIEWS)} now={now} />);
  const search = screen.getByRole<HTMLInputElement>('searchbox', { name: 'Search mentors' });
  fireEvent.change(search, { target: { value: 'Maya' } });
  const trigger = screen.getByRole('button', { name: "View Maya Patel's profile" });
  fireEvent.click(trigger);
  const dialog = await screen.findByRole('dialog', { name: 'Maya Patel' });
  fireEvent.keyDown(dialog, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(document.activeElement).toBe(trigger);
  expect(search.value).toBe('Maya');
  expect(screen.getAllByRole('article')).toHaveLength(1);

  fireEvent.click(trigger);
  fireEvent.click(within(await screen.findByRole('dialog', { name: 'Maya Patel' })).getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(document.activeElement).toBe(trigger);
  expect(search.value).toBe('Maya');
});

it('opens Alex’s existing full profile while retaining catalogue state for the return visit', async () => {
  const mentors = getPrototypeMentors(prices, INITIAL_REVIEWS);
  const { rerender } = render(<MentorCatalogueScreen mentors={mentors} now={now} />);
  const search = screen.getByRole<HTMLInputElement>('searchbox', { name: 'Search mentors' });
  fireEvent.change(search, { target: { value: 'Alex TypeScript' } });
  fireEvent.click(screen.getByRole('button', { name: "View Alex Laurent's profile" }));
  fireEvent.click(within(await screen.findByRole('dialog', { name: 'Alex Laurent' })).getByRole('button', { name: 'View full profile' }));
  await waitFor(() => expect(navigate).toHaveBeenCalledWith('s1'));
  expect(screen.queryByRole('dialog')).toBeNull();
  rerender(<MentorCatalogueScreen mentors={getPrototypeMentors({ 25: 200, 50: 360 }, INITIAL_REVIEWS)} now={now} />);
  expect(search.value).toBe('Alex TypeScript');
  expect(screen.getAllByRole('article')).toHaveLength(1);
  expect(screen.getByText('25 min: PLN 200')).toBeTruthy();
});

it('closes the portalled profile on a screen change without refocusing the hidden catalogue', async () => {
  render(<MentorCatalogueScreen mentors={getPrototypeMentors(prices, INITIAL_REVIEWS)} now={now} />);
  const trigger = screen.getByRole('button', { name: "View Maya Patel's profile" });
  fireEvent.click(trigger);
  await screen.findByRole('dialog', { name: 'Maya Patel' });
  fireEvent(document, new CustomEvent('devmentor:screen-change', { detail: 's1' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(document.activeElement).not.toBe(trigger);
  expect(navigate).not.toHaveBeenCalled();
  fireEvent(document, new CustomEvent('devmentor:screen-change', { detail: 's19' }));
  fireEvent.click(trigger);
  fireEvent.keyDown(await screen.findByRole('dialog', { name: 'Maya Patel' }), { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(document.activeElement).toBe(trigger);
});

it('routes homepage discovery actions to the catalogue and keeps Meet Alex on the named profile', () => {
  render(<LandingScreen reviews={INITIAL_REVIEWS} />);
  for (const button of screen.getAllByRole('button', { name: 'Find your mentor' })) {
    fireEvent.click(button);
    expect(navigate).toHaveBeenLastCalledWith('s19');
  }
  fireEvent.click(screen.getByRole('button', { name: 'Find a mentor' }));
  expect(navigate).toHaveBeenLastCalledWith('s19');
  fireEvent.click(screen.getByRole('button', { name: 'Meet Alex' }));
  expect(navigate).toHaveBeenLastCalledWith('s1');
});

it('provides a route back to the catalogue from the full mentor profile', () => {
  render(<MentorProfileScreen prices={prices} reviews={INITIAL_REVIEWS} />);
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Main navigation' })).getByRole('button', { name: 'Mentors' }));
  expect(navigate).toHaveBeenCalledWith('s19');
});

it('uses Alex’s current prices, submitted reviews and selectable slots in catalogue data', () => {
  const [alex] = getPrototypeMentors({ 25: 220, 50: 400 }, INITIAL_REVIEWS.slice(0, 2), [
    { id: 'late', start: '2026-09-11T14:00:00Z' },
    { id: 'taken', start: '2026-09-10T10:00:00Z', blockedReason: 'Already booked' },
    { id: 'soon', start: '2026-09-10T09:00:00Z' },
    { id: 'early', start: '2026-09-11T10:00:00Z' },
  ]);
  expect(alex).toMatchObject({ price25: 220, price50: 400, reviewCount: 2, averageRating: 4.5, nextAvailableAt: '2026-09-11T10:00:00Z' });
  expect(alex.availableSlots).toEqual(['2026-09-11T10:00:00Z', '2026-09-11T14:00:00Z']);
  expect(getPrototypeMentors(prices, [], [])[0]).toMatchObject({ reviewCount: 0, averageRating: 0, nextAvailableAt: null, availableSlots: [] });
});

it('uses saved profile edits for catalogue search, cards and the selected profile details', async () => {
  const demo = createMentorDemo();
  const alex = DEMO_ACCOUNTS.find(account => account.id === 'alex')!;
  const description = 'I help you test Python data imports and trace failed records.';
  demo.saveProfile(alex, { displayName: 'Alex Rowan', description, publicWorkUrl: 'https://github.com/example', stacks: ['Python'] });
  const profile = demo.getPublic('alex')!;
  const mentors = getPrototypeMentors(prices, INITIAL_REVIEWS, profile.slots, profile);
  expect(mentors[0]).toMatchObject({ name: 'Alex Rowan', headline: 'Python', introduction: description, stacks: ['Python'], topics: ['Python'], bio: [description], initials: 'AR' });
  const onFullProfile = vi.fn();
  render(<MentorCatalogueScreen mentors={mentors} now={now} onFullProfile={onFullProfile}/>);
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search mentors' }), { target: { value: 'Rowan Python' } });
  expect(screen.getAllByRole('article')).toHaveLength(1);
  expect(screen.queryByRole('button', { name: "View Alex Laurent's profile" })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: "View Alex Rowan's profile" }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Alex Rowan' }));
  expect(dialog.getAllByText(description).length).toBeGreaterThan(0);
  expect(dialog.queryByText('TypeScript types and narrowing')).toBeNull();
  fireEvent.click(dialog.getByRole('button', { name: 'View full profile' }));
  await waitFor(() => expect(onFullProfile).toHaveBeenCalledOnce());
});

it('opens every catalogue mentor by identity, including a profile without times', async () => {
  const onFullProfile = vi.fn();
  const mentors = getPrototypeMentors(prices, INITIAL_REVIEWS);
  render(<MentorCatalogueScreen mentors={mentors} now={now} onFullProfile={onFullProfile}/>);
  for (const mentor of mentors) {
    fireEvent.click(screen.getByRole('button', {name: `View ${mentor.name}'s profile`}));
    fireEvent.click(within(await screen.findByRole('dialog', {name: mentor.name})).getByRole('button',{name:'View full profile'}));
    await waitFor(() => expect(onFullProfile).toHaveBeenLastCalledWith(mentor.id === 'alex-laurent' ? 'alex' : mentor.id));
  }
});

it('synchronizes booked slots, missing prices and review totals for every catalogue profile', () => {
 const demo=createMentorDemo();
 const list=getPrototypeMentors(prices,INITIAL_REVIEWS);
 const profiles=demo.getPublished();
 const maya=profiles.find(p=>p.ownerId==='maya-patel')!;
 maya.slots[0].blockedReason='Booked';
 maya.slots.push({id:'soon',start:'2026-09-10T08:01:00Z'});
 const lena=profiles.find(p=>p.ownerId==='lena-kowalska')!;
 lena.prices[25]=null;
 const sofia=profiles.find(p=>p.ownerId==='sofia-martins')!;
 sofia.prices[50]=null;
 const result=synchronizeMentors(list,profiles.filter(p=>p.ownerId!=='tomasz-zielinski'),{alex:INITIAL_REVIEWS});
 expect(result.map(p=>p.id)).toEqual(['alex-laurent','maya-patel','daniel-okafor']);
 expect(result[0].averageRating).toBeCloseTo(4.6667,3);
 expect(result[1].nextAvailableAt).toBe(maya.slots[1].start);
 expect(result[1].reviewCount).toBe(0);
 expect(result[2].nextAvailableAt).toBeNull();
});

it('includes a newly published mentor only once both prices are set', () => {
 const demo=createMentorDemo();const taylor=DEMO_ACCOUNTS.find(a=>a.id==='taylor')!;
 demo.saveProfile(taylor,{displayName:'Taylor Morgan',description:'Accessible React forms',publicWorkUrl:'https://example.test/work',stacks:['React']});
 demo.publishProfile(taylor);
 const list=getPrototypeMentors(prices,INITIAL_REVIEWS);
 expect(synchronizeMentors(list,demo.getPublished(),{}).some(p=>p.id==='taylor')).toBe(false);
 demo.savePrices(taylor,{25:200,50:380});
 expect(synchronizeMentors(list,demo.getPublished(),{}).find(p=>p.id==='taylor')).toMatchObject({name:'Taylor Morgan',price50:380});
});

it('shows the selected mentor’s own public details, specialties and availability', () => {
  const demo = createMentorDemo();
  const profiles = demo.getPublished();
  const mentors = getPrototypeMentors(prices, INITIAL_REVIEWS);
  const maya = profiles.find(profile => profile.ownerId === 'maya-patel')!;
  const details = mentors.find(mentor => mentor.id === 'maya-patel')!;
  const view = render(<MentorProfileScreen prices={prices} reviews={[]} profile={maya} details={details}/>);
  expect(screen.getByRole('heading', { name: maya.displayName })).toBeTruthy();
  expect(screen.getByText(details.languages.join(', '))).toBeTruthy();
  expect(screen.getByRole('heading', { name: details.specialties[0].title })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'View public work' }).getAttribute('href')).toBe(maya.publicWorkUrl);
  expect(screen.queryByRole('heading', { name: 'Sample answer' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Choose a session' }));
  expect(navigate).toHaveBeenLastCalledWith('s3');
  view.rerender(<MentorProfileScreen prices={prices} reviews={[]} profile={{ ...maya, slots: [] }} details={details}/>);
  expect(screen.getByText('No times available right now.')).toBeTruthy();
  view.rerender(<MentorProfileScreen prices={prices} reviews={[]} profile={maya} bookable={false}/>);
  expect(screen.getByText('Not bookable yet')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Choose a session' })).toBeNull();
});

it('keeps Alex’s work sample only while the published technologies match it', () => {
  const profile = createMentorDemo().getPublic('alex')!;
  const details = getPrototypeMentors(prices, INITIAL_REVIEWS)[0];
  const view = render(<MentorProfileScreen prices={prices} reviews={INITIAL_REVIEWS} profile={profile} details={details}/>);
  expect(screen.getByRole('heading', { name: 'Sample answer' })).toBeTruthy();
  view.rerender(<MentorProfileScreen prices={prices} reviews={[]} profile={{ ...profile, stacks: ['TypeScript'] }}/>);
  expect(screen.queryByRole('heading', { name: 'Sample answer' })).toBeNull();
  view.rerender(<MentorProfileScreen prices={prices} reviews={[]} profile={{ ...profile, stacks: ['Python'] }}/>);
  expect(screen.queryByRole('heading', { name: 'Sample answer' })).toBeNull();
});

it('returns a visitor from an unpublished profile to the catalogue', () => {
  render(<MentorProfileScreen prices={prices} reviews={[]} profile={null}/>);
  expect(screen.getByText('This profile is not published')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Browse mentors' }));
  expect(navigate).toHaveBeenLastCalledWith('s19');
});


it('returns a mentor from their unpublished profile to the editor', () => {
  authDemo.reset();
  authDemo.github('alex', 'success');
  function Preview() {
    const auth = useAuthController(false);
    return <AuthContext.Provider value={auth}><MentorProfileScreen prices={prices} reviews={[]} profile={null}/></AuthContext.Provider>;
  }
  render(<Preview/>);
  fireEvent.click(screen.getByRole('button', { name: 'Back to profile editor' }));
  expect(navigate).toHaveBeenLastCalledWith('s27');
  authDemo.reset();
});

it('restores card focus when the profile action is clicked through its text or icon', async () => {
  render(<MentorCatalogueScreen mentors={getPrototypeMentors(prices, INITIAL_REVIEWS)} now={now}/>);
  const trigger = screen.getByRole('button', { name: "View Alex Laurent's profile" });
  const label = document.createTreeWalker(trigger, NodeFilter.SHOW_TEXT).nextNode()!;
  const icon = trigger.querySelector('svg')!;
  expect(label).toBeTruthy();
  expect(icon).toBeTruthy();
  for (const target of [label, icon]) {
    fireEvent.click(target);
    const dialog = within(await screen.findByRole('dialog', { name: 'Alex Laurent' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Back to results' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(trigger);
  }
});
