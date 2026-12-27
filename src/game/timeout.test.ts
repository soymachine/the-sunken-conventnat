import { describe, expect, it } from 'vitest';
import { botAct } from './bot';
import { CMDS, Client, Msg, TURN_SECONDS } from './engine';
import { verify } from './verify';

function seeded(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/**
 * A stand-in for the online room: the server puts messages in order and stamps them; each captain hears of them (and
 * of their own) only when their link is up. A phone that is locked neither hears nor speaks until it wakes.
 */
class Room {
  now = 1_000_000;
  log: Msg[] = [];
  captains: { c: Client; up: boolean; out: Msg[]; heard: number }[] = [];
  constructor(public seed: number, r: () => number) {
    for (const me of [0, 1] as const) {
      const q = { up: true, out: [] as Msg[], heard: 0 } as (typeof this.captains)[number];
      q.c = new Client(me, seed, (m) => q.out.push(JSON.parse(JSON.stringify(m))), r, `C${me}`, 'blitz');
      this.captains.push(q);
    }
  }
  /** One captain's link: first what the server has for them, then what they had waiting to send (as the database does). */
  sync(i: number) {
    const q = this.captains[i];
    if (!q.up) return;
    const hear = () => { while (q.heard < this.log.length) q.c.receive(JSON.parse(JSON.stringify(this.log[q.heard++]))); };
    hear();
    while (q.out.length) { this.log.push({ ...q.out.shift()!, at: this.now++ }); hear(); }
  }
  settle() { for (let k = 0; k < 40; k++) { this.sync(0); this.sync(1); } }
  get a() { return this.captains[0].c; }
  get b() { return this.captains[1].c; }
}
async function room(seed = 5, led = false) {
  const r = new Room(seed, seeded(seed));
  if (led) { r.a.cmd = CMDS[seed % 5]; r.b.cmd = CMDS[Math.floor(seed / 5) % 5]; }
  await r.a.ready(); await r.b.ready(); r.settle();
  expect(r.a.pub.phase).toBe('battle');
  return r;
}
const GLASS = TURN_SECONDS.blitz * 1000;
const pubs = (r: Room) => [r.a, r.b].map((c) => JSON.stringify(c.pub));
const honest = async (r: Room) => {
  if (r.a.pub.phase !== 'over') { r.a.resign(); r.settle(); }
  r.settle();
  return [await verify(r.a.log, 1, 'classic', r.seed, 'blitz'), await verify(r.a.log, 0, 'classic', r.seed, 'blitz')];
};
const sailAny = (c: Client) => { for (const s of c.ships) for (const d of [1, -1] as const) if (c.reach(s.id, d) > 0 && c.sail(s.id, d)) return s; throw new Error('no ship can sail'); };

describe('a turn the other captain let run out', () => {
  it('may be closed once its time is up by the server, and not before', async () => {
    const r = await room();
    r.now += GLASS - 5000;
    expect(r.b.callTime()).toBe(true); r.settle();
    expect(r.a.pub.current).toBe(0); // too soon: nothing happens, for either
    r.now += 6000;
    expect(r.b.callTime()).toBe(true); r.settle();
    expect(r.a.pub.current).toBe(1);
    expect(r.b.myTurn).toBe(true);
    expect(pubs(r)[0]).toBe(pubs(r)[1]);
  });

  it('cannot be closed by its own captain, nor in another round, nor with an older game', async () => {
    const r = await room();
    expect(r.a.callTime()).toBe(false);
    r.now += GLASS * 2;
    r.captains[1].out.push({ t: 'timeout', round: 9, by: 1 }); r.settle();
    expect(r.a.pub.current).toBe(0);
    r.b.pub.sides[0].proto = undefined;
    expect(r.b.callTime()).toBe(false);
  });

  it('a move made on a phone with no signal is taken back if the turn was closed meanwhile', async () => {
    const r = await room();
    r.captains[0].up = false;
    const lie = () => JSON.stringify(r.a.ships.map((s) => [s.id, s.x, s.y, s.dir, s.hits]));
    const before = lie();
    sailAny(r.a);
    expect(lie()).not.toBe(before);
    r.now += GLASS + 1; r.b.callTime(); r.sync(1);
    // The other captain plays a whole turn of theirs: the lost move must not slip into the next one.
    r.b.endTurn(); r.sync(1);
    r.captains[0].up = true; r.settle();
    expect(lie()).toBe(before);
    expect(r.a.pub.ap).toBe(r.b.pub.ap);
    expect(r.a.can()).toBe(true);
    sailAny(r.a); r.settle();
    expect(pubs(r)[0]).toBe(pubs(r)[1]);
    expect(await honest(r)).toEqual([null, null]);
  });

  it('waiting for an absent captain\'s answer does not eat into the turn, nor can it be called', async () => {
    const r = await room();
    r.captains[1].up = false;
    r.a.attack('shot', 5, 5); r.sync(0);
    r.now += GLASS * 3;
    r.captains[1].up = true; r.settle();
    expect(r.a.pub.pending).toBe(false);
    r.b.callTime(); r.settle();
    expect(r.a.pub.current).toBe(0);
  });

  it('a page reloaded with a move on its way neither loses it nor makes it twice', async () => {
    const r = await room();
    sailAny(r.a);
    const snap = JSON.parse(JSON.stringify(r.a.snapshot())), q = r.captains[0];
    q.c = new Client(0, r.seed, (m) => q.out.push(JSON.parse(JSON.stringify(m))), seeded(99), 'C0', 'blitz');
    q.c.restore(snap); q.heard = 0;
    expect(q.c.can()).toBe(false);
    r.settle();
    expect(q.c.can()).toBe(true);
    expect(pubs(r)[0]).toBe(pubs(r)[1]);
    expect(await honest(r)).toEqual([null, null]);
  });

  it('whole battles with links that come and go: both charts agree and both logs check out', async () => {
    const SEEDS = 60;
    let called = 0, undone = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const r = await room(seed, true), rnd = seeded(seed * 77);
      for (let k = 0; k < 5000 && r.a.pub.phase !== 'over'; k++) {
        r.now += Math.floor(rnd() * 4000);
        const i = rnd() < 0.5 ? 0 : 1, q = r.captains[i];
        if (rnd() < 0.05) q.up = !q.up;
        if (rnd() < 0.7) { const c = q.c; if (c.can()) { const mv = rnd(); if (mv < 0.25) { try { sailAny(c); } catch { botAct(c, rnd); } } else botAct(c, rnd); } }
        if (q.up && !q.c.myTurn && rnd() < 0.3 && r.now - (q.c.pub.turnAt ?? 0) > GLASS) q.c.callTime();
        const n = r.log.length;
        r.sync(i);
        for (const m of r.log.slice(n)) if (m.t === 'timeout') called++;
      }
      for (const q of r.captains) q.up = true;
      r.settle();
      expect(pubs(r)[0]).toBe(pubs(r)[1]);
      undone += r.log.filter((m, i) => m.t === 'move' && r.log.slice(0, i).some((q) => q.t === 'timeout' && 1 - q.by === m.by && q.round === m.r)).length;
      expect(await honest(r), `seed ${seed}`).toEqual([null, null]);
      expect(pubs(r)[0]).toBe(pubs(r)[1]);
    }
    expect(called).toBeGreaterThan(50);
    expect(undone).toBeGreaterThan(5);
  });
});
