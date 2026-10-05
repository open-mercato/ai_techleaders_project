import { MAX_ANSWER_LENGTH } from '@devmentor/db/answer-limits';
import { describe, expect, it } from 'vitest';
import { answerUpdateSchema } from './answer-update.schema';

describe('answerUpdateSchema', () => {
  it('accepts an answer and stores it trimmed', () => {
    expect(answerUpdateSchema.parse({ body: '  Use a transaction here.  ' })).toEqual({
      body: 'Use a transaction here.',
    });
  });

  it('accepts a body of exactly the bound the column allows', () => {
    const body = 'x'.repeat(MAX_ANSWER_LENGTH);

    expect(answerUpdateSchema.parse({ body })).toEqual({ body });
  });

  it.each([
    { case: 'missing', input: {} },
    { case: 'empty', input: { body: '' } },
    { case: 'whitespace only', input: { body: '   \n\t ' } },
    { case: 'not a string', input: { body: 42 } },
    { case: 'one character over the bound', input: { body: 'x'.repeat(MAX_ANSWER_LENGTH + 1) } },
  ])('refuses a body that is $case', ({ input }) => {
    expect(answerUpdateSchema.safeParse(input).success).toBe(false);
  });

  it('says what to do about each refusal', () => {
    const empty = answerUpdateSchema.safeParse({ body: '  ' });
    const long = answerUpdateSchema.safeParse({ body: 'x'.repeat(MAX_ANSWER_LENGTH + 1) });

    expect(empty.error?.issues[0]?.message).toBe('Write the answer before posting it.');
    expect(long.error?.issues[0]?.message).toBe('Keep the answer to 20,000 characters or fewer.');
  });

  it('strips fields outside the request contract', () => {
    expect(answerUpdateSchema.parse({ body: 'Hello', writtenAnswerAt: 'now' })).toEqual({
      body: 'Hello',
    });
  });
});
