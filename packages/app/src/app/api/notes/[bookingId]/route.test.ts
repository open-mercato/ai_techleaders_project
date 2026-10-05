import type {
  Cradle,
  NoteDraftInput,
  NoteVersionDto,
  NoteViewDto,
  OwnedResourceRouteOptions,
} from '@devmentor/core';
import { ConflictError, noteDraftSchema } from '@devmentor/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Options = OwnedResourceRouteOptions<NoteViewDto | NoteVersionDto, NoteDraftInput>;

const state = vi.hoisted(() => ({
  options: undefined as Options | undefined,
  getForParty: vi.fn(),
  saveDraft: vi.fn(),
}));

vi.mock('@devmentor/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@devmentor/core')>()),
  makeOwnedResourceRoute: (options: Options) => {
    state.options = options;
    return { GET: 'GET', PUT: 'PUT' };
  },
}));

const route = await import('./route');
const cradle = {
  sessionNoteService: { getForParty: state.getForParty, saveDraft: state.saveDraft },
} as unknown as Cradle;
const BOOKING_ID = '50000000-0000-4000-8000-000000000001';

function options(): Options {
  if (state.options === undefined) throw new Error('route.ts did not configure its resource');
  return state.options;
}

function request(method: string): Request {
  return new Request(`https://devmentor.test/api/notes/${BOOKING_ID}`, { method });
}

beforeEach(() => {
  vi.clearAllMocks();
  state.getForParty.mockResolvedValue({ current: null, history: [] });
  state.saveDraft.mockResolvedValue({ id: 'n1', version: 1 });
});

describe('/api/notes/[bookingId]', () => {
  it('exposes GET and PUT and nothing that lists notes', () => {
    expect(route.dynamic).toBe('force-dynamic');
    expect(route.GET).toBe('GET');
    expect(route.PUT).toBe('PUT');
  });

  it('asks for no role and validates only the draft shape', () => {
    expect(options().role).toBeUndefined();
    expect(options().updateSchema).toBe(noteDraftSchema);
  });

  it('reads the note of the session named in the address', async () => {
    await expect(
      options().get?.(request('GET'), cradle, { bookingId: BOOKING_ID }),
    ).resolves.toEqual({ current: null, history: [] });
    expect(state.getForParty).toHaveBeenCalledExactlyOnceWith(BOOKING_ID);
  });

  it('saves the validated draft into the session named in the address', async () => {
    await options().update?.(request('PUT'), cradle, { bookingId: [BOOKING_ID] }, { body: 'Notes.' });

    expect(state.saveDraft).toHaveBeenCalledExactlyOnceWith(BOOKING_ID, { body: 'Notes.' });
  });

  it.each(['get', 'update'] as const)('refuses an address with no booking id on %s', async (verb) => {
    const call =
      verb === 'get'
        ? options().get?.(request('GET'), cradle, undefined)
        : options().update?.(request('PUT'), cradle, undefined, { body: 'x' });

    await expect(call).rejects.toMatchObject({ code: 'not_found' });
    expect(state.getForParty).not.toHaveBeenCalled();
    expect(state.saveDraft).not.toHaveBeenCalled();
  });

  it('passes a state refusal through for the envelope mapper', async () => {
    const conflict = new ConflictError('The written answer comes first.');
    state.saveDraft.mockRejectedValue(conflict);

    await expect(
      options().update?.(request('PUT'), cradle, { bookingId: BOOKING_ID }, { body: 'x' }),
    ).rejects.toBe(conflict);
  });
});
