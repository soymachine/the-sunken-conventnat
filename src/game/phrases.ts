// Between strangers (a quick match) bottles carry only the Navy's set phrases, and a rude name is struck out.
// Each browser screens what the other sends, so a modified client cannot slip free text through.

/** The phrases a captain may cast in a bottle to a stranger (English; the i18n table holds the Spanish). */
export const PHRASES = [
  'Fair winds, and a fair fight!',
  'A fine shot!',
  'Ha! Only water!',
  'You will not find me so easily.',
  'The sea is on my side today.',
  'Well fought, captain.',
  'Good game!',
  'Forgive me, I must leave soon.',
] as const;

/** What a stranger's bottle holds when its words are not one of the phrases. */
export const SEA_WATER = 'The bottle held only sea water.';

export const isPhrase = (s: string) => (PHRASES as readonly string[]).includes(s);

// Roots of words no captain's name should carry (English and Spanish). Checked against a folded copy of the name:
// lower case, no accents, digits read as letters, and everything but letters dropped. Roots that hide inside
// ordinary names (Hancock, Canal, Conor) are left out: a false alarm only shows "Captain", but it should be rare.
const ROOTS = [
  'fuck', 'shit', 'cunt', 'bitch', 'whore', 'slut', 'nigg', 'faggot', 'rapist', 'nazi', 'hitler', 'pussy', 'penis', 'porn', 'retard',
  'puta', 'puto', 'mierda', 'polla', 'joder', 'follar', 'cabron', 'gilipoll', 'maricon', 'zorra', 'pendej', 'verga', 'chinga', 'culero', 'mamon', 'subnormal', 'violad',
];
const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/[0134578@$]/g, (d) => ({ '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', $: 's' })[d]!)
  .replace(/[^a-z]/g, '');

/** A stranger's name as it may be shown: unchanged, or "Captain" when it carries a word on the list. */
export function cleanName(name: string): string {
  const n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 20);
  const f = fold(n);
  return !n || ROOTS.some((r) => f.includes(fold(r))) ? 'Captain' : n;
}
