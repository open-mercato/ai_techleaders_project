import type {
  Cradle,
  NoteDeclineInput,
  NoteVersionDto,
  OwnedCollectionRouteOptions,
} from '@devmentor/core';
import { ConflictError, noteDeclineSchema } from '@devmentor/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  options: undefined as OwnedCollectionRouteOptions<NoteVersionDto, NoteDeclineInput> | undefined,
  decline: vi.fn(),
}));

vi.mock('@devmentor/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@devmentor/core')>()),
  makeOwnedCollectionRoute: (
    options: OwnedCollectionRouteOptions<NoteVersionDto, NoteDeclineInput>,
  ) => {
    state.options = options;
    return { GET: 'COLLECTION_GET', POST: 'POST' };
  },
}));

const route = await import('./route');
const cradle = { sessionNoteService: { decline: state.decline } } as unknown as Cradle;
const BOOKING_ID = '50000000-0000-4000-8000-000000000001';

function options(): OwnedCollectionRouteOptions<NoteVersionDto, NoteDeclineInput> {
  if (state.options === undefined) throw new Error('route.ts did not configure its collection');
  return state.options;
}

function request(): Request {
  return new Request(`https://devmentor.test/api/notes/${BOOKING_ID}/decline`, { method: 'POST' });
}

beforeEach(() => {
  vi.clearAllMocks();
  state.decline.mockResolvedValue({ id: 'n1', status: 'declined' });
});

describe('POST /api/notes/[bookingId]/decline', () => {
  it('exposes only POST, so the note has one read path', () => {
    expect(route.dynamic).toBe('force-dynamic');
    expect(route.POST).toBe('POST');
    expect(route).not.toHaveProperty('GET');
  });

  it('asks for no role and validates only the comment shape', () => {
    expect(options().role).toBeUndefined();
    expect(options().createSchema).toBe(noteDeclineSchema);
    expect(options().list).toBeUndefined();
  });

  it('declines the note of the session named in the address with the validated comment', async () => {
    await expect(
      options().create?.(request(), cradle, { bookingId: BOOKING_ID }, { comment: 'Too vague.' }),
    ).resolves.toEqual({ id: 'n1', status: 'declined' });
    expect(state.decline).toHaveBeenCalledExactlyOnceWith(BOOKING_ID, { comment: 'Too vague.' });
  });

  it('refuses an address with no booking id, before reaching the service', async () => {
    await expect(
      options().create?.(request(), cradle, undefined, { comment: 'x' }),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect(state.decline).not.toHaveBeenCalled();
  });

  it('passes a state refusal through for the envelope mapper', async () => {
    const conflict = new ConflictError('There is no note waiting for your decision.');
    state.decline.mockRejectedValue(conflict);

    await expect(
      options().create?.(request(), cradle, { bookingId: BOOKING_ID }, { comment: 'x' }),
    ).rejects.toBe(conflict);
  });
});
