import { describe, expect, it } from 'vitest';
import { PHRASES, cleanName, isPhrase } from './phrases';

describe('names between strangers', () => {
  it('keeps ordinary names, accents and all', () => {
    for (const n of ['Anne Bonny', 'Hancock', 'Conor', 'Peacock', 'José Ñúñez', 'Canal', 'Dickens']) expect(cleanName(n)).toBe(n);
  });
  it('strikes out rude ones, however they are spelt', () => {
    for (const n of ['Fuck', 'f.u.c.k', 'Sh1t', 'PUTA madre', 'gilipollas', 'c a b r ó n']) expect(cleanName(n)).toBe('Captain');
  });
  it('gives a nameless captain a name and trims a long one', () => {
    expect(cleanName('   ')).toBe('Captain');
    expect(cleanName('x'.repeat(40))).toHaveLength(20);
  });
});

describe('set phrases', () => {
  it('knows its own phrases and nothing else', () => {
    for (const p of PHRASES) expect(isPhrase(p)).toBe(true);
    expect(isPhrase('Meet me at example.com')).toBe(false);
  });
});
