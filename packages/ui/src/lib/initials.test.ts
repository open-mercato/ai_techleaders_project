import { expect, it } from 'vitest';
import { initialsFor } from './initials';

it('takes the first letter of the first two words', () => {
  expect(initialsFor('Ada Lovelace')).toBe('AL');
  expect(initialsFor('Alex Laurent Marchand')).toBe('AL');
});

it('upper-cases what it finds', () => {
  expect(initialsFor('ada lovelace')).toBe('AL');
});

it('handles a single word and surrounding or repeated whitespace', () => {
  expect(initialsFor('Ada')).toBe('A');
  expect(initialsFor('  Ada   Lovelace  ')).toBe('AL');
});

it('yields nothing rather than throwing on a name with no words', () => {
  expect(initialsFor('   ')).toBe('');
  expect(initialsFor('')).toBe('');
});
