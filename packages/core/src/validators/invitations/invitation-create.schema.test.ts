import { describe, expect, it } from 'vitest';
import {
  INVITATION_STACK_TAG_OPTIONS,
  invitationCreateSchema,
  invitationReportQuerySchema,
} from './invitation-create.schema';

const valid = {
  batchId: '40000000-0000-4000-8000-000000000001',
  email: 'ada@example.com',
  stackTags: ['TypeScript', 'AI agents'],
};

function errorsFor(body: unknown): Record<string, string[]> {
  const result = invitationCreateSchema.safeParse(body);
  if (result.success) return {};
  const errors: Record<string, string[]> = {};
  for (const issue of result.error.issues) (errors[issue.path.join('.')] ??= []).push(issue.message);
  return errors;
}

describe('invitationCreateSchema', () => {
  it('accepts a batch, an address and a non-empty subset of the four technologies', () => {
    expect(invitationCreateSchema.parse(valid)).toEqual(valid);
    expect(
      invitationCreateSchema.parse({
        ...valid,
        stackTags: ['TypeScript', 'React', 'Python', 'AI agents'],
      }).stackTags,
    ).toHaveLength(4);
  });

  it('offers exactly the four R16 technologies', () => {
    expect(INVITATION_STACK_TAG_OPTIONS).toEqual(['TypeScript', 'React', 'Python', 'AI agents']);
  });

  it('requires a batch id', () => {
    expect(errorsFor({ ...valid, batchId: 'batch-1' }).batchId).toEqual([
      'Choose the batch to invite into.',
    ]);
    expect(errorsFor({ ...valid, batchId: undefined }).batchId).toBeDefined();
  });

  it('requires a valid email address', () => {
    expect(errorsFor({ ...valid, email: 'not-an-email' }).email).toEqual([
      'Enter a valid email address.',
    ]);
  });

  it('refuses no technology, one outside R16, and a repeated one', () => {
    expect(errorsFor({ ...valid, stackTags: [] }).stackTags).toEqual([
      'Choose at least one technology.',
    ]);
    expect(errorsFor({ ...valid, stackTags: ['Rust'] })['stackTags.0']).toBeDefined();
    expect(errorsFor({ ...valid, stackTags: ['React', 'React'] }).stackTags).toEqual([
      'Choose each technology only once.',
    ]);
  });
});

describe('invitationReportQuerySchema', () => {
  it('accepts a uuid batch and refuses a missing or malformed one', () => {
    expect(invitationReportQuerySchema.safeParse({ batch: valid.batchId }).success).toBe(true);
    expect(invitationReportQuerySchema.safeParse({ batch: null }).success).toBe(false);
    expect(invitationReportQuerySchema.safeParse({ batch: 'batch-1' }).success).toBe(false);
  });
});
