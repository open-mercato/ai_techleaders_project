import { NotFoundError } from '@devmentor/core';
import { describe, expect, it } from 'vitest';
import { disputeIdFrom } from './dispute-id';

describe('disputeIdFrom', () => {
  it('reads the [id] segment, first value when repeated', () => {
    expect(disputeIdFrom({ id: 'd-1' })).toBe('d-1');
    expect(disputeIdFrom({ id: ['d-2', 'd-3'] })).toBe('d-2');
  });

  it('404s when Next passed no id', () => {
    expect(() => disputeIdFrom(undefined)).toThrow(NotFoundError);
    expect(() => disputeIdFrom({})).toThrow('This dispute does not exist.');
  });
});
