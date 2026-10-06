import { MAX_DECLINE_COMMENT_LENGTH } from '@devmentor/db/note-limits';
import { describe, expect, it } from 'vitest';
import { noteDeclineSchema } from './note-decline.schema';

describe('noteDeclineSchema', () => {
  it('accepts a comment and stores it trimmed', () => {
    expect(noteDeclineSchema.parse({ comment: '  Too vague.  ' })).toEqual({
      comment: 'Too vague.',
    });
  });

  it('accepts a comment of exactly the bound', () => {
    const comment = 'x'.repeat(MAX_DECLINE_COMMENT_LENGTH);

    expect(noteDeclineSchema.parse({ comment })).toEqual({ comment });
  });

  it.each([
    { case: 'missing', input: {} },
    { case: 'empty', input: { comment: '' } },
    { case: 'whitespace only', input: { comment: '  \n ' } },
    { case: 'not a string', input: { comment: 7 } },
    {
      case: 'one character over the bound',
      input: { comment: 'x'.repeat(MAX_DECLINE_COMMENT_LENGTH + 1) },
    },
  ])('refuses a comment that is $case', ({ input }) => {
    expect(noteDeclineSchema.safeParse(input).success).toBe(false);
  });

  it('says what to do about each refusal', () => {
    const empty = noteDeclineSchema.safeParse({ comment: ' ' });
    const long = noteDeclineSchema.safeParse({
      comment: 'x'.repeat(MAX_DECLINE_COMMENT_LENGTH + 1),
    });

    expect(empty.error?.issues[0]?.message).toBe(
      'Say what you would like changed, so your mentor can redraft.',
    );
    expect(long.error?.issues[0]?.message).toBe(
      'Keep the comment to 2,000 characters or fewer.',
    );
  });
});
