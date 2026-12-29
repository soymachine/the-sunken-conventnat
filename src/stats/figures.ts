// From the anonymous events (src/net/stats.ts) to the figures on the statistics desk. Pure: no network, no page.
export interface Ev {
  k: 'visit' | 'open' | 'fight' | 'end' | 'tutorial' | 'seek' | 'room';
  /** The day it was filed under (days since 1970, UTC). */
  day: number;
  t: number; src: string; ui: 'desk' | 'phone'; lang: string; v: string;
  d?: number; r?: number; n?: number; mode?: string; vs?: string; seat?: number; cmd?: string; how?: string; reason?: string;
  rounds?: number; mins?: number; step?: number; secs?: number; found?: boolean; again?: boolean;
}
export const DAY = 24 * 3600_000;
export const dayOf = (s: string) => Math.round(Date.parse(`${s}T00:00:00Z`) / DAY);
export const dayName = (d: number) => new Date(d * DAY).toISOString().slice(0, 10);

/** stats/<day>/<id> as the database gives it. Events filed under a day that is not theirs are dropped. */
export function flatten(tree: Record<string, Record<string, Omit<Ev, 'day'>>> | null): Ev[] {
  const out: Ev[] = [];
  for (const [d, evs] of Object.entries(tree ?? {})) {
    const day = dayOf(d);
    for (const e of Object.values(evs)) if (Math.abs(Math.floor(e.t / DAY) - day) <= 1) out.push({ ...e, day });
  }
  return out;
}

export interface Part { of: number; is: number }
export const share = (p: Part) => (p.of ? p.is / p.of : null);
const count = <T,>(a: T[], f: (x: T) => boolean) => a.reduce((n, x) => n + (f(x) ? 1 : 0), 0);
export function median(a: number[]): number | null {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
const played = (e: Ev) => e.k === 'end' && (e.how === 'win' || e.how === 'loss');
const fresh = (e: Ev) => e.k === 'visit' && e.r === 0;

/** The first battles, step by step: how many players reach each one. */
export function funnel(evs: Ev[]) {
  return {
    visited: count(evs, fresh),
    opened: count(evs, (e) => e.k === 'open' && e.n === 1),
    fought: count(evs, (e) => e.k === 'fight' && e.n === 1),
    finished: count(evs, (e) => played(e) && e.n === 1),
    again: count(evs, (e) => e.k === 'fight' && e.n === 2),
  };
}

/** Of those who first came on a day whose `after`-th day later is over, how many were back on that very day. */
export function returned(evs: Ev[], after: number, today: number): Part {
  const ripe = (first: number) => first + after < today;
  const days = new Set(evs.filter(fresh).map((e) => e.day));
  return { of: count(evs, (e) => fresh(e) && ripe(e.day)), is: count(evs, (e) => e.k === 'visit' && e.d === after && (e.r ?? 0) > 0 && days.has(e.day - after) && ripe(e.day - after)) };
}
/** Of the new players, how many came back on any later day so far. */
export const cameBack = (evs: Ev[]): Part => {
  const from = Math.min(...evs.map((e) => e.day));
  return { of: count(evs, fresh), is: count(evs, (e) => e.k === 'visit' && e.r === 1 && e.day - (e.d ?? 0) >= from) };
};

/** One line for each kind of battle and rival. */
export function battles(evs: Ev[]) {
  const rows = new Map<string, Ev[]>();
  for (const e of evs) if (e.k === 'fight' || e.k === 'end') { const k = `${e.mode}|${e.vs}`; rows.set(k, [...(rows.get(k) ?? []), e]); }
  return [...rows].map(([k, l]) => {
    const [mode, vs] = k.split('|'), over = l.filter(played);
    return {
      mode, vs, begun: count(l, (e) => e.k === 'fight'),
      finished: over.length, quit: count(l, (e) => e.how === 'quit'),
      rounds: median(over.map((e) => e.rounds ?? 0)), mins: median(over.map((e) => e.mins ?? 0)), wins: count(over, (e) => e.how === 'win'),
    };
  }).sort((a, b) => b.begun - a.begun);
}

/** At which round unfinished battles were dropped, in bands of five. */
export function dropped(evs: Ev[]) {
  const bands = new Map<number, number>();
  for (const e of evs) if (e.k === 'end' && (e.how === 'quit' || e.how === 'left')) { const b = Math.min(6, Math.floor(Math.max(0, (e.rounds ?? 1) - 1) / 5)); bands.set(b, (bands.get(b) ?? 0) + 1); }
  return Array.from({ length: 7 }, (_, i) => ({ label: i === 6 ? '31+' : `${i * 5 + 1}–${i * 5 + 5}`, n: bands.get(i) ?? 0 }));
}

export function tutorials(evs: Ev[]) {
  const l = evs.filter((e) => e.k === 'tutorial'), steps = new Map<number, number>();
  for (const e of l) if (e.how !== 'done') steps.set(e.step ?? 0, (steps.get(e.step ?? 0) ?? 0) + 1);
  return { all: l.length, done: count(l, (e) => e.how === 'done'), skipped: count(l, (e) => e.how === 'skip'), steps: [...steps].sort((a, b) => a[0] - b[0]) };
}

export function online(evs: Ev[]) {
  const seeks = evs.filter((e) => e.k === 'seek'), found = seeks.filter((e) => e.found);
  return { seeks: seeks.length, found: found.length, wait: median(found.map((e) => e.secs ?? 0)), rooms: count(evs, (e) => e.k === 'room'), joined: count(evs, (e) => e.k === 'fight' && e.vs === 'friend' && e.seat === 0 && !e.again) };
}

export function commanders(evs: Ev[]) {
  const rows = new Map<string, { n: number; over: number; wins: number }>();
  for (const e of evs) {
    if (e.k !== 'fight' && !played(e)) continue;
    const r = rows.get(e.cmd ?? 'none') ?? { n: 0, over: 0, wins: 0 };
    if (e.k === 'fight') r.n++; else { r.over++; if (e.how === 'win') r.wins++; }
    rows.set(e.cmd ?? 'none', r);
  }
  return [...rows].map(([cmd, r]) => ({ cmd, ...r })).sort((a, b) => b.n - a.n);
}

export function sources(evs: Ev[]) {
  const by = new Map<string, Ev[]>();
  for (const e of evs) by.set(e.src, [...(by.get(e.src) ?? []), e]);
  return [...by].map(([src, l]) => ({ src, ...funnel(l), back: cameBack(l) })).sort((a, b) => b.visited - a.visited);
}

/** New and returning visits, day by day, with the empty days too. */
export function daily(evs: Ev[], from: number, to: number) {
  const out = Array.from({ length: to - from + 1 }, (_, i) => ({ day: from + i, fresh: 0, back: 0, fights: 0 }));
  for (const e of evs) { const r = out[e.day - from]; if (!r) continue; if (fresh(e)) r.fresh++; else if (e.k === 'visit') r.back++; else if (e.k === 'fight') r.fights++; }
  return out;
}
