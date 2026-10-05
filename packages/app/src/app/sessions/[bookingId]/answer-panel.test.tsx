// @vitest-environment jsdom
import type { SessionAnswerDto } from '@devmentor/core';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ANSWER_MENTOR_OWED_MESSAGE,
  ANSWER_OWED_CAPTION,
  AnswerPanel,
  postedLabel,
  type AnswerPanelProps,
} from './answer-panel';

const BOOKING_ID = '50000000-0000-4000-8000-000000000001';
const POSTED: SessionAnswerDto = {
  body: 'Validate at the boundary.\nThen trust the type.',
  postedAt: '2026-09-14T17:00:00.000Z',
};

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function panel(overrides: Partial<AnswerPanelProps> = {}) {
  const onPosted = vi.fn();
  const props: AnswerPanelProps = {
    bookingId: BOOKING_ID,
    viewerRole: 'mentee',
    mentorName: 'Alex Laurent',
    windowState: 'ended',
    answer: null,
    answerOwed: true,
    timeZone: 'UTC',
    onPosted,
    ...overrides,
  };
  return { onPosted, ...render(<AnswerPanel {...props} />) };
}

function respondWith(data: unknown, status = 200) {
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: true, data }), { status }));
}

describe('postedLabel', () => {
  it('names the day, the time and the zone, with no dot or middle dot', () => {
    expect(postedLabel(POSTED.postedAt, 'UTC')).toBe('Posted Monday 14 September at 17:00 UTC');
    expect(postedLabel(POSTED.postedAt, 'UTC')).not.toMatch(/[·•]/);
  });

  it('reads the instant in the viewer zone', () => {
    expect(postedLabel(POSTED.postedAt, 'Asia/Tokyo')).toBe('Posted Tuesday 15 September at 02:00 Asia/Tokyo');
  });
});

describe('AnswerPanel for the mentee', () => {
  it('is absent before the session starts', () => {
    const { container } = panel({ windowState: 'not_started' });

    expect(container.querySelector('h3')).toBeNull();
  });

  it('is absent while the session is open and nothing is owed yet', () => {
    const { container } = panel({ windowState: 'open', answerOwed: false });

    expect(container.querySelector('h3')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('says the answer is awaited, names no date and offers no editor', () => {
    panel();

    expect(screen.getByText('Awaiting answer')).toBeTruthy();
    expect(screen.getByText(ANSWER_OWED_CAPTION)).toBeTruthy();
    expect(screen.getByText('From Alex Laurent')).toBeTruthy();
    expect(screen.queryByText(/Posted/)).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows a posted answer with when it arrived, and still no editor or replace control', () => {
    panel({ answer: POSTED, answerOwed: false });

    expect(screen.getByText(/Validate at the boundary\./).textContent).toBe(POSTED.body);
    expect(screen.getByText('Posted Monday 14 September at 17:00 UTC')).toBeTruthy();
    expect(screen.queryByText('Awaiting answer')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /Replace/ })).toBeNull();
  });

  it('shows a posted answer even while the session is still open', () => {
    panel({ answer: POSTED, answerOwed: false, windowState: 'open' });

    expect(screen.getByText('Posted')).toBeTruthy();
  });

  it('announces a short status politely rather than the whole answer', () => {
    const awaited = panel();
    expect(awaited.container.querySelector('[aria-live="polite"]')?.textContent)
      .toBe('The written answer is awaited.');
    cleanup();

    const posted = panel({ answer: POSTED, answerOwed: false });
    expect(posted.container.querySelector('[aria-live="polite"]')?.textContent)
      .toBe('The written answer has been posted.');
    cleanup();

    const absent = panel({ windowState: 'open', answerOwed: false });
    expect(absent.container.querySelector('[aria-live="polite"]')?.textContent).toBe('');
  });
});

describe('AnswerPanel for the mentor', () => {
  const mentor = { viewerRole: 'mentor', mentorName: 'you' } as const;

  it('is absent before the session starts, because the route would refuse the post', () => {
    panel({ ...mentor, windowState: 'not_started', answerOwed: false });

    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('offers an optional editor while the session is open', () => {
    panel({ ...mentor, windowState: 'open', answerOwed: false });

    expect(screen.getByRole('textbox', { name: /Written answer/ })).toBeTruthy();
    expect(screen.getByText(/post the answer now or after the session/)).toBeTruthy();
    expect(screen.queryByText(ANSWER_MENTOR_OWED_MESSAGE)).toBeNull();
    expect(screen.getByRole('button', { name: 'Post answer' })).toBeTruthy();
  });

  it('says the answer is still owed once the window has closed', () => {
    panel(mentor);

    expect(screen.getByText(ANSWER_MENTOR_OWED_MESSAGE)).toBeTruthy();
    expect(screen.getByRole('textbox', { name: /Written answer/ })).toBeTruthy();
  });

  it('puts the answer through the PUT route with the CSRF header and reports what was stored', async () => {
    respondWith(POSTED, 200);
    const { onPosted } = panel(mentor);

    fireEvent.change(screen.getByRole('textbox', { name: /Written answer/ }), {
      target: { value: '  Validate at the boundary.  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Post answer' }));

    await waitFor(() => expect(onPosted).toHaveBeenCalledExactlyOnceWith(POSTED));
    const [path, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(path).toBe(`/api/sessions/${BOOKING_ID}/answer`);
    expect(init.method).toBe('PUT');
    expect((init.headers as Record<string, string>)['x-devmentor-request']).toBe('1');
    expect(JSON.parse(init.body as string)).toEqual({ body: 'Validate at the boundary.' });
  });

  it('refuses an empty answer on the field, without calling the server', async () => {
    const { onPosted } = panel(mentor);

    fireEvent.click(screen.getByRole('button', { name: 'Post answer' }));

    expect((await screen.findByRole('alert')).textContent).toContain('Write the answer before posting it.');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(onPosted).not.toHaveBeenCalled();
  });

  it('shows the posted answer with a way to replace it, and no editor until asked', () => {
    panel({ ...mentor, answer: POSTED, answerOwed: false });

    expect(screen.getByText('Posted Monday 14 September at 17:00 UTC')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Replace the answer' })).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('opens the editor on the current text, and cancel closes it without a request', () => {
    panel({ ...mentor, answer: POSTED, answerOwed: false });

    fireEvent.click(screen.getByRole('button', { name: 'Replace the answer' }));
    const box = screen.getByRole('textbox', { name: /Written answer/ }) as HTMLTextAreaElement;
    expect(box.value).toBe(POSTED.body);
    expect(screen.getByRole('button', { name: 'Replace answer' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Replace the answer' })).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('closes the editor once the replacement is stored', async () => {
    const replaced = { body: 'A better answer.', postedAt: POSTED.postedAt };
    respondWith(replaced);
    const { onPosted } = panel({ ...mentor, answer: POSTED, answerOwed: false });

    fireEvent.click(screen.getByRole('button', { name: 'Replace the answer' }));
    fireEvent.change(screen.getByRole('textbox', { name: /Written answer/ }), {
      target: { value: 'A better answer.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Replace answer' }));

    await waitFor(() => expect(onPosted).toHaveBeenCalledExactlyOnceWith(replaced));
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
  });
});
