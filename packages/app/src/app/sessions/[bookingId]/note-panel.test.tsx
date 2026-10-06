// @vitest-environment jsdom
import type { NoteVersionDto, NoteViewDto } from '@devmentor/core';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface ResourceOptions {
  pollMs?: number;
  pollWhile?: (data: NoteViewDto | undefined) => boolean;
}

const state = vi.hoisted(() => ({ resource: vi.fn() }));

vi.mock('@devmentor/ui/backend', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@devmentor/ui/backend')>()),
  useApiResource: (path: string, options?: ResourceOptions) => state.resource(path, options),
}));

const {
  NOTE_ANSWER_FIRST_COPY,
  NOTE_NOTHING_AWAITS_COPY,
  NotePanel,
  noteUnsettled,
  sentLabel,
} = await import('./note-panel');

const BOOKING_ID = '50000000-0000-4000-8000-000000000001';
const SENT_AT = '2026-09-14T17:30:00.000Z';
const fetchMock = vi.fn();

function version(overrides: Partial<NoteVersionDto> = {}): NoteVersionDto {
  return {
    id: 'n1',
    version: 1,
    body: 'Revisit transactions.\nThen retry.',
    status: 'draft',
    declineComment: null,
    sentAt: null,
    decidedAt: null,
    updatedAt: '2026-09-14T17:10:00.000Z',
    ...overrides,
  };
}

function noteView(overrides: Partial<NoteViewDto> = {}): NoteViewDto {
  const current = overrides.current === undefined ? null : overrides.current;
  return {
    current,
    history: current === null ? [] : [current],
    declineCount: 0,
    canDraft: false,
    viewerRole: 'mentee',
    ...overrides,
  };
}

function resourceOf(data: NoteViewDto | undefined, extra: Record<string, unknown> = {}) {
  const reload = vi.fn();
  state.resource.mockReturnValue({ data, loading: false, error: undefined, reload, ...extra });
  return reload;
}

function panel(
  role: 'mentee' | 'mentor',
  overrides: Partial<Parameters<typeof NotePanel>[0]> = {},
) {
  return render(<NotePanel
    bookingId={BOOKING_ID}
    viewerRole={role}
    mentorName={role === 'mentee' ? 'Alex Laurent' : 'you'}
    answerPosted
    timeZone="UTC"
    pollMs={30_000}
    {...overrides}
  />);
}

beforeEach(() => {
  state.resource.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function respondWith(data: unknown) {
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: true, data }), { status: 200 }));
}

describe('sentLabel', () => {
  it('names the day, the time and the zone, with no dot or middle dot', () => {
    expect(sentLabel(SENT_AT, 'UTC')).toBe('Sent Monday 14 September at 17:30 UTC');
    expect(sentLabel(SENT_AT, 'UTC')).not.toMatch(/[·•]/);
    expect(sentLabel(SENT_AT, 'Asia/Tokyo')).toBe('Sent Tuesday 15 September at 02:30 Asia/Tokyo');
  });

  it('says so when it has not been sent', () => {
    expect(sentLabel(null, 'UTC')).toBe('Not sent yet');
  });
});

describe('noteUnsettled', () => {
  it('keeps polling until the note is approved', () => {
    expect(noteUnsettled(undefined)).toBe(true);
    expect(noteUnsettled(noteView())).toBe(true);
    expect(noteUnsettled(noteView({ current: version({ status: 'awaiting_approval' }) }))).toBe(true);
    expect(noteUnsettled(noteView({ current: version({ status: 'approved' }) }))).toBe(false);
  });
});

describe('NotePanel without an answer', () => {
  it('is absent for the mentee and asks for nothing', () => {
    const { container } = panel('mentee', { answerPosted: false });

    expect(container.innerHTML).toBe('');
    expect(state.resource).not.toHaveBeenCalled();
  });

  it('tells the mentor the answer comes first, and asks for nothing', () => {
    panel('mentor', { answerPosted: false });

    expect(screen.getByText(NOTE_ANSWER_FIRST_COPY)).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(state.resource).not.toHaveBeenCalled();
  });
});

describe('NotePanel loading', () => {
  it('reads its own resource at the cadence it was given', () => {
    resourceOf(noteView());

    panel('mentee');

    expect(state.resource.mock.calls[0]?.[0]).toBe(`/api/notes/${BOOKING_ID}`);
    const options = state.resource.mock.calls[0]?.[1] as ResourceOptions;
    expect(options.pollMs).toBe(30_000);
    expect(options.pollWhile).toBe(noteUnsettled);
  });

  it('shows a loading message, then the server error or a fallback', () => {
    state.resource.mockReturnValue({ data: undefined, loading: true, error: undefined, reload: vi.fn() });
    const first = panel('mentee');
    expect(screen.getByText('Opening the session note')).toBeTruthy();
    first.unmount();

    state.resource.mockReturnValue({ data: undefined, loading: false, error: 'No.', reload: vi.fn() });
    const second = panel('mentee');
    expect(screen.getByText('No.')).toBeTruthy();
    second.unmount();

    state.resource.mockReturnValue({ data: undefined, loading: false, error: undefined, reload: vi.fn() });
    panel('mentee');
    expect(screen.getByText('We could not open the session note.')).toBeTruthy();
  });
});

describe('NotePanel for the mentee', () => {
  it('says nothing awaits them when there is no sent note, with no editor', () => {
    resourceOf(noteView());

    panel('mentee');

    expect(screen.getByText(NOTE_NOTHING_AWAITS_COPY)).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('shows a sent note as awaiting approval, read-only, with no control for its text', () => {
    resourceOf(noteView({ current: version({ status: 'awaiting_approval', sentAt: SENT_AT }) }));

    const { container } = panel('mentee');

    expect(screen.getByText('Awaiting approval')).toBeTruthy();
    expect(screen.getByText(/Revisit transactions\./)).toBeTruthy();
    expect(screen.getByText('By Alex Laurent')).toBeTruthy();
    expect(screen.getByText('Sent Monday 14 September at 17:30 UTC')).toBeTruthy();
    expect(screen.getByText('A note is waiting for your approval.')).toBeTruthy();
    // R12: the absence is the feature. The mentee decides; they never edit.
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(container.querySelector('textarea, input')).toBeNull();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Decline with a comment',
      'Approve note',
    ]);
  });

  it('asks for confirmation before approving, and cancelling puts the choice back', () => {
    resourceOf(noteView({ current: version({ status: 'awaiting_approval', sentAt: SENT_AT }) }));
    panel('mentee');

    fireEvent.click(screen.getByRole('button', { name: 'Approve note' }));

    expect(screen.getByText(/Approving is final/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Cancel',
      'Yes, approve this note',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Approve note' })).toBeTruthy();
  });

  it('approves through the route once confirmed, then re-reads the note', async () => {
    const reload = resourceOf(noteView({
      current: version({ status: 'awaiting_approval', sentAt: SENT_AT }),
    }));
    respondWith(version({ status: 'approved', sentAt: SENT_AT }));
    panel('mentee');

    fireEvent.click(screen.getByRole('button', { name: 'Approve note' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, approve this note' }));

    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`/api/notes/${BOOKING_ID}/approve`);
    expect(init.method).toBe('POST');
    expect(screen.getByText('Note approved.')).toBeTruthy();
  });

  it('declines with a comment through the route, then re-reads the note', async () => {
    const reload = resourceOf(noteView({
      current: version({ status: 'awaiting_approval', sentAt: SENT_AT }),
    }));
    respondWith(version({ status: 'declined', declineComment: 'Too vague.', sentAt: SENT_AT }));
    panel('mentee');

    fireEvent.click(screen.getByRole('button', { name: 'Decline with a comment' }));
    // Cancel before the primary action, right-aligned by the form's own footer.
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Cancel',
      'Decline note',
    ]);
    fireEvent.change(screen.getByRole('textbox', { name: /What should change/ }), {
      target: { value: 'Too vague.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Decline note' }));

    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`/api/notes/${BOOKING_ID}/decline`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ comment: 'Too vague.' });
    expect(screen.getByText('Note declined. Your mentor will redraft it.')).toBeTruthy();
  });

  it('refuses a decline with no comment on the comment field, before any request', async () => {
    resourceOf(noteView({ current: version({ status: 'awaiting_approval', sentAt: SENT_AT }) }));
    panel('mentee');

    fireEvent.click(screen.getByRole('button', { name: 'Decline with a comment' }));
    fireEvent.click(screen.getByRole('button', { name: 'Decline note' }));

    expect(
      await screen.findByText('Say what you would like changed, so your mentor can redraft.'),
    ).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('backs out of a decline without sending anything', () => {
    resourceOf(noteView({ current: version({ status: 'awaiting_approval', sentAt: SENT_AT }) }));
    panel('mentee');

    fireEvent.click(screen.getByRole('button', { name: 'Decline with a comment' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByRole('button', { name: 'Approve note' })).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('offers no decision on an approved note, and the mentee has no editor on a declined one', () => {
    resourceOf(noteView({ current: version({ status: 'approved', sentAt: SENT_AT }) }));
    const approved = panel('mentee');
    expect(screen.queryByRole('button')).toBeNull();
    approved.unmount();

    resourceOf(noteView({
      current: version({ status: 'declined', declineComment: 'Too vague.', sentAt: SENT_AT }),
    }));
    panel('mentee');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByText('Requested changes')).toBeTruthy();
    expect(screen.getByText(/waiting for your mentor's redraft/)).toBeTruthy();
  });

  it('shows an approved note without any status announcement', () => {
    resourceOf(noteView({ current: version({ status: 'approved', sentAt: SENT_AT }) }));

    panel('mentee');

    expect(screen.getByText('Approved')).toBeTruthy();
    expect(screen.getByText('This note is private. Approving it does not publish it.')).toBeTruthy();
  });

  it('quotes a decline comment on a refused version and lists the history', () => {
    const declined = version({
      id: 'n1',
      status: 'declined',
      declineComment: 'Too vague.',
      sentAt: SENT_AT,
      decidedAt: '2026-09-14T18:00:00.000Z',
    });
    const approved = version({ id: 'n2', version: 2, status: 'approved', sentAt: SENT_AT });
    const awaiting = version({ id: 'n3', version: 3, status: 'awaiting_approval', sentAt: SENT_AT });
    const unsent = version({ id: 'n4', version: 4, status: 'draft' });
    const noComment = version({ id: 'n5', version: 5, status: 'declined', decidedAt: SENT_AT });
    resourceOf(noteView({
      current: declined,
      history: [declined, approved, awaiting, unsent, noComment],
      declineCount: 2,
    }));

    panel('mentee');

    expect(screen.getAllByText('Too vague.').length).toBeGreaterThan(0);
    expect(screen.getByText('Requested changes')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Note version history' })).toBeTruthy();
    expect(screen.getByText('Approved by the mentee.')).toBeTruthy();
    expect(screen.getByText("Waiting for the mentee's decision.")).toBeTruthy();
    expect(screen.getByText('Saved as a draft.')).toBeTruthy();
    expect(screen.getByText('The mentee asked for changes.')).toBeTruthy();
  });
});

describe('NotePanel for the mentor', () => {
  it('offers the first draft once the answer exists, and saves it through the route', async () => {
    const reload = resourceOf(noteView({ viewerRole: 'mentor', canDraft: true }));
    respondWith(version());
    panel('mentor');

    expect(screen.queryByRole('button', { name: 'Send for approval' })).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: /Private session note/ }), {
      target: { value: 'First thoughts.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`/api/notes/${BOOKING_ID}`);
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body as string)).toEqual({ body: 'First thoughts.' });
    expect(screen.getByText('Draft saved.')).toBeTruthy();
  });

  it('refuses an empty draft on the field, before any request', async () => {
    resourceOf(noteView({ viewerRole: 'mentor', canDraft: true }));
    panel('mentor');

    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    expect(await screen.findByText('Write the note before saving it.')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('prefills the saved draft and sends it for approval', async () => {
    const draft = version({ body: 'Saved text.' });
    const reload = resourceOf(noteView({ viewerRole: 'mentor', canDraft: true, current: draft }));
    respondWith(version({ status: 'awaiting_approval', sentAt: SENT_AT }));
    panel('mentor');

    expect((screen.getByRole('textbox', { name: /Private session note/ }) as HTMLTextAreaElement).value)
      .toBe('Saved text.');
    fireEvent.click(screen.getByRole('button', { name: 'Send for approval' }));

    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`/api/notes/${BOOKING_ID}/send`);
    expect(init.method).toBe('POST');
    expect(screen.getByText('Sent for approval.')).toBeTruthy();
  });

  it('shows a sent version read-only, waiting for the mentee', () => {
    resourceOf(noteView({
      viewerRole: 'mentor',
      canDraft: false,
      current: version({ status: 'awaiting_approval', sentAt: SENT_AT }),
    }));

    panel('mentor');

    expect(screen.getByText("The note is waiting for the mentee's decision.")).toBeTruthy();
    expect(screen.getByText('By you')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the mentee\'s comment against a declined version and redrafts it as the next one', async () => {
    const declined = version({
      body: 'Old text.',
      status: 'declined',
      declineComment: 'Too vague.',
      sentAt: SENT_AT,
    });
    const reload = resourceOf(noteView({
      viewerRole: 'mentor',
      canDraft: true,
      current: declined,
      declineCount: 1,
    }));
    respondWith(version({ version: 2 }));
    panel('mentor');

    expect(screen.getByText('Changes requested')).toBeTruthy();
    expect(screen.getByText('Requested changes')).toBeTruthy();
    expect(screen.getAllByText('Too vague.').length).toBeGreaterThan(0);
    expect(screen.getByText('The mentee asked for changes. Redraft the note below.')).toBeTruthy();
    const box = screen.getByRole('textbox', { name: 'Redraft as version 2' }) as HTMLTextAreaElement;
    expect(box.value).toBe('Old text.');
    fireEvent.change(box, { target: { value: 'Sharper text.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save redraft' }));

    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`/api/notes/${BOOKING_ID}`);
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body as string)).toEqual({ body: 'Sharper text.' });
    expect(screen.getByText('Redraft saved.')).toBeTruthy();
  });

  it('still offers the redraft when a declined version somehow carries no comment', () => {
    resourceOf(noteView({
      viewerRole: 'mentor',
      canDraft: true,
      current: version({ status: 'declined', sentAt: SENT_AT }),
    }));

    panel('mentor');

    expect(screen.queryByText('Requested changes')).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Redraft as version 2' })).toBeTruthy();
  });

  it('shows an approved note to the mentor, private and with nothing to change', () => {
    resourceOf(noteView({
      viewerRole: 'mentor',
      current: version({ status: 'approved', sentAt: SENT_AT }),
    }));

    panel('mentor');

    expect(screen.getByText('Approved')).toBeTruthy();
    expect(screen.getByText('This note is private. Approving it does not publish it.')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows nothing to edit while the answer has not reached the poll yet', () => {
    resourceOf(noteView({ viewerRole: 'mentor', canDraft: false }));

    const { container } = panel('mentor');

    expect(screen.queryByRole('textbox')).toBeNull();
    expect(container.querySelector('h2')).toBeNull();
  });
});
