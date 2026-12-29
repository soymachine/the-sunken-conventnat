import { describe, expect, it } from 'vitest';
import { Ev, battles, cameBack, daily, dayOf, dropped, flatten, funnel, median, online, returned, sources } from './figures';
import { source, visit } from './tally';

describe('the browser\'s tally', () => {
  it('tells each day once, with the days since the first visit and the days played before', () => {
    const a = visit(null, 100, 'direct');
    expect(a.tell).toEqual({ d: 0, r: 0 });
    expect(visit(a.tally, 100, 'x').tell).toBeNull();
    const b = visit(a.tally, 101, 'x');
    expect(b.tell).toEqual({ d: 1, r: 1 });
    expect(b.tally.src).toBe('direct'); // where the first visit came from stays
    expect(visit(b.tally, 107, 'x').tell).toEqual({ d: 7, r: 2 });
  });
  it('starts afresh after thirteen months, or if the clock went back', () => {
    const a = visit(null, 100, 'direct').tally;
    expect(visit(a, 600, 'poki.com').tell).toEqual({ d: 0, r: 0 });
    expect(visit(a, 90, 'direct').tell).toEqual({ d: 0, r: 0 });
  });
  it('knows where a visit comes from, keeping only the site', () => {
    const at = (s: string, h: string, r: string) => source(s, h, r, 'game.app');
    expect(at('?src=Reddit!', '', 'https://a.com/')).toBe('reddit');
    expect(at('', '#AB2C', 'https://web.whatsapp.com/')).toBe('invite');
    expect(at('', '', 'https://www.crazygames.com/game/x?user=1')).toBe('crazygames.com');
    expect(at('', '', 'https://game.app/terms.html')).toBe('direct');
    expect(at('', '', '')).toBe('direct');
  });
});

describe('the figures', () => {
  const ev = (k: Ev['k'], day: number, x: Partial<Ev> = {}): Ev => ({ k, day, t: day * 864e5, src: 'direct', ui: 'desk', lang: 'en', v: '1', ...x });
  const B = { mode: 'blitz', vs: 'machine', seat: 0, cmd: 'none' };
  const evs = [
    // Three come on day 10. One finishes and starts another, one surrenders, one only looks.
    ...[1, 2, 3].map(() => ev('visit', 10, { d: 0, r: 0 })),
    ev('open', 10, { ...B, n: 1 }), ev('open', 10, { ...B, n: 1 }), ev('fight', 10, { ...B, n: 1 }), ev('fight', 10, { ...B, n: 1 }),
    ev('end', 10, { ...B, n: 1, how: 'win', rounds: 20, mins: 8 }), ev('end', 10, { ...B, n: 1, how: 'quit', rounds: 6, mins: 2 }), ev('fight', 10, { ...B, n: 2 }),
    ev('visit', 11, { d: 1, r: 1 }), ev('visit', 17, { d: 7, r: 2 }),
    ev('visit', 17, { d: 0, r: 0, src: 'poki.com' }),
  ];
  it('the funnel', () => expect(funnel(evs)).toEqual({ visited: 4, opened: 2, fought: 2, finished: 1, again: 1 }));
  it('the return, only of those whose day has come', () => {
    expect(returned(evs, 1, 18)).toEqual({ of: 3, is: 1 });
    expect(returned(evs, 1, 19)).toEqual({ of: 4, is: 1 });
    expect(returned(evs, 7, 18)).toEqual({ of: 3, is: 1 });
    expect(returned(evs, 7, 17)).toEqual({ of: 0, is: 0 });
    expect(cameBack(evs)).toEqual({ of: 4, is: 1 });
    // Someone whose first visit is before the period does not count as one of its players.
    expect(cameBack([...evs, ev('visit', 12, { d: 5, r: 1 })])).toEqual({ of: 4, is: 1 });
  });
  it('battles, dropped rounds, sources and days', () => {
    expect(battles(evs)).toEqual([{ mode: 'blitz', vs: 'machine', begun: 3, finished: 1, quit: 1, rounds: 20, mins: 8, wins: 1 }]);
    expect(dropped(evs).map((d) => d.n)).toEqual([0, 1, 0, 0, 0, 0, 0]);
    expect(sources(evs).map((s) => [s.src, s.visited])).toEqual([['direct', 3], ['poki.com', 1]]);
    expect(daily(evs, 9, 11)).toEqual([{ day: 9, fresh: 0, back: 0, fights: 0 }, { day: 10, fresh: 3, back: 0, fights: 3 }, { day: 11, fresh: 0, back: 1, fights: 0 }]);
    expect([median([]), median([3, 1]), median([5, 1, 2])]).toEqual([null, 2, 2]);
  });
  it('a rematch is not a room that found its friend', () => {
    const f = { mode: 'classic', vs: 'friend', cmd: 'none' };
    const l = [ev('room', 10, { mode: 'classic' }), ev('fight', 10, { ...f, seat: 0, n: 1 }), ev('fight', 10, { ...f, seat: 1, n: 1 }), ev('fight', 10, { ...f, seat: 0, n: 2, again: true })];
    expect(online(l)).toMatchObject({ rooms: 1, joined: 1 });
  });
  it('drops events filed under a day that is not theirs', () => {
    const e = { k: 'visit' as const, t: Date.parse('2026-12-29T10:00:00Z'), src: 'direct', ui: 'desk' as const, lang: 'en', v: '1' };
    expect(flatten({ '2026-12-29': { a: e }, '2027-03-01': { b: e } }).map((x) => x.day)).toEqual([dayOf('2026-12-29')]);
    expect(flatten(null)).toEqual([]);
  });
});
