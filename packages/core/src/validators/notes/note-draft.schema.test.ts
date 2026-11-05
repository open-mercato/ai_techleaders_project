import { MAX_NOTE_LENGTH } from '@devmentor/db/note-limits';
import { describe, expect, it } from 'vitest';
import { noteDraftSchema } from './note-draft.schema';

describe('noteDraftSchema', () => {
  it('accepts a note and stores it trimmed', () => {
    expect(noteDraftSchema.parse({ body: '  Revisit transactions.  ' })).toEqual({
      body: 'Revisit transactions.',
    });
  });

  it('accepts a body of exactly the bound the column allows', () => {
    const body = 'x'.repeat(MAX_NOTE_LENGTH);

    expect(noteDraftSchema.parse({ body })).toEqual({ body });
  });

  it.each([
    { case: 'missing', input: {} },
    { case: 'empty', input: { body: '' } },
    { case: 'whitespace only', input: { body: '   \n\t ' } },
    { case: 'not a string', input: { body: 42 } },
    { case: 'one character over the bound', input: { body: 'x'.repeat(MAX_NOTE_LENGTH + 1) } },
  ])('refuses a body that is $case', ({ input }) => {
    expect(noteDraftSchema.safeParse(input).success).toBe(false);
  });

  it('says what to do about each refusal', () => {
    const empty = noteDraftSchema.safeParse({ body: '  ' });
    const long = noteDraftSchema.safeParse({ body: 'x'.repeat(MAX_NOTE_LENGTH + 1) });

    expect(empty.error?.issues[0]?.message).toBe('Write the note before saving it.');
    expect(long.error?.issues[0]?.message).toBe('Keep the note to 20,000 characters or fewer.');
  });

  it('strips fields outside the request contract', () => {
    expect(noteDraftSchema.parse({ body: 'Hello', status: 'approved' })).toEqual({
      body: 'Hello',
    });
  });
});
