// The browser's own tally behind the anonymous statistics (src/net/stats.ts). Pure: no storage, no network.
const DAY = 24 * 3600_000;
/** What this browser remembers of itself. Never sent as it is. */
export interface Tally {
  /** Days (UTC, counted from 1970) of the first visit and of the latest one told. */
  first: number; last: number;
  /** Different days with a visit, and battles begun. */
  days: number; n: number;
  /** Where the first visit came from. */
  src: string;
  /** The battle number already told as opened; the battle told as begun, when, and the one told as over. */
  opened: number; fight: string; at: number; over: string;
}

/** The tally starts afresh after about thirteen months. */
const TALLY_DAYS = 395;
export const dayNumber = (t: number) => Math.floor(t / DAY);

/** The tally after a visit today, and what to tell of it: nothing, if today's visit has been told already. */
export function visit(old: Tally | null, today: number, src: string): { tally: Tally; tell: { d: number; r: number } | null } {
  // A clock set back, or a tally too old to keep: start again.
  if (!old || today < old.first || today - old.first > TALLY_DAYS) old = null;
  const tally: Tally = old ? { ...old } : { first: today, last: -1, days: 0, n: 0, src, opened: 0, fight: '', at: 0, over: '' };
  if (tally.last === today) return { tally, tell: null };
  const tell = { d: today - tally.first, r: tally.days };
  tally.last = today; tally.days++;
  return { tally, tell };
}

/** Where a visit comes from: ?src= in a link of ours, a friend's room, the site that led here, or nowhere known. */
export function source(search: string, hash: string, referrer: string, host: string): string {
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9.-]/g, '').slice(0, 40);
  const own = clean(new URLSearchParams(search).get('src') ?? '');
  if (own) return own;
  if (/^#[A-Z0-9]{4}$/i.test(hash)) return 'invite';
  try { const h = new URL(referrer).hostname.replace(/^www\./, ''); if (h && h !== host) return clean(h) || 'direct'; } catch { /* no referrer */ }
  return 'direct';
}
