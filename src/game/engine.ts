// Message protocol, the public state both captains agree on, and the Client that
// holds one captain's private fleet. Every message is applied by both clients in
// the same order; whoever owns the waters resolves what lands on them.
import { Order, pickOrder } from './orders';
import { ITEMS, Item, MAX_ITEMS, START_DOUBLOONS } from './powerups';
import {
  headingOf, useBoard, AP_PER_TURN, CellResult, Dir, KRAKEN_SEALS, Kind, MAELSTROM_MAX_RING, MAELSTROM_ROUND, N, Revealed, Rnd, Role, Ship, XY, attackCells, countScan, inBoard, inKraken, inZone, legalPlacement, peekFits, safe, peekShips, randomFleet, zoneFits,
  repairShip, maelstromPush, resolveAttack, ricochet, skipInReach, driftFleet, sailReach, sailShip, shipAt, shipCells, turnShip, canTurnShip, turnCost, Way, soundCount, ZONE,
} from './rules';

/** Blitz is the classic battle on a smaller chart with a smaller fleet and a short clock. */
export type Mode = 'classic' | 'convoy' | 'blitz';
/** How long a turn lasts; in the last seconds the clock ticks, and at 0 the turn ends by itself. */
/** Online: how long the other captain may be gone before this one may claim the battle. */
export const FORFEIT_SECONDS = 120;
export const TURN_SECONDS: Record<Mode, number> = { classic: 90, convoy: 90, blitz: 30 };
/** Longest message in a bottle, in characters. */
export const NOTE_MAX = 80;
/** Rounds the Admiral has to bring the cargo home. */
export const SEASON = 12;
export const CRATES = 3;
export type AttackSrc = 'shot' | 'broadside' | 'chain' | 'fireship' | 'double';
/** Commanders (an option on Classic, see docs/commanders.md): each has one power and one drawback. */
export type Cmd = 'tidewarden' | 'stormcaller' | 'spymaster' | 'gunmaster' | 'deepspeaker';
export const CMDS: Cmd[] = ['tidewarden', 'stormcaller', 'spymaster', 'gunmaster', 'deepspeaker'];
/** How many times each commander's main power may be used in a battle (cooldowns are in the reducer). */
export const SQUALL_AP = 1, GALE_EVERY = 2, SOUND_AP = 0;
/** The Spymaster's soundings: every how many rounds, and from which round (objects, so balance runs can try others). */
export const SPY = { every: 6, from: 4 };
/** The Deepspeaker's Kraken: seals it asks, strikes it makes, and turns it holds its patch after them. */
export const DEEP = { seals: 2, strikes: 2, linger: 2 };
/** From which round the Tidewarden may bind the tide (an object, so balance runs can try other values). */
export const TIDE = { from: 14, ap: 0 };
// The Tidewarden has no power (and no drawback): he plays as Classic with no commander.
export const CMD_USES: Record<Cmd, number> = { tidewarden: 0, stormcaller: 3, spymaster: 99, gunmaster: 3, deepspeaker: 99 };
export type Placement = Pick<Ship, 'id' | 'x' | 'y' | 'dir' | 'rev'>;
/** Private record of a captain's hidden moves, revealed after the battle for verification. */
export type Act = { k: 'sail'; id: number; delta: 1 | -1; steps: number } | { k: 'turn'; id: number; way: Way } | { k: 'repair'; id: number; idx: number } | { k: 'undo' }
  /** Where my fog bank lies: kept from the enemy, disclosed only when the logs are checked. */
  | { k: 'fog'; x: number; y: number };

export type Body =
  /** `p`: which messages this captain's game understands (PROTO); older ones do not say. */
  | { t: 'ready'; hash: string; name: string; cmd?: Cmd; p?: number }
  | { t: 'bind'; delay: boolean }
  | { t: 'squall'; dir: number }
  | { t: 'gale'; wind: number }
  | { t: 'sound'; axis: 'row' | 'col'; i: number }
  | { t: 'soundResult'; axis: 'row' | 'col'; i: number; count: number }
  | { t: 'attack'; src: AttackSrc; cells: XY[] }
  | { t: 'result'; results: CellResult[]; chained: boolean; lost: boolean; kraken?: true }
  | { t: 'kraken'; x: number; y: number }
  | { t: 'drowned'; results: CellResult[]; lost: boolean }
  /** A hidden move. `ap`: what it cost when more than one (turning about a long ship, or a badly damaged one). */
  | { t: 'move'; kind: 'sail' | 'turn'; debris: XY[]; treasure?: XY; wake?: number; home?: true; ap?: number }
  /** The captain takes back their last move, which left nothing behind on the chart: its points come back. */
  | { t: 'undo' }
  | { t: 'power' }
  | { t: 'powerResult'; col: number }
  | { t: 'scan'; x: number; y: number; src: 'cutter' | 'spyglass' }
  | { t: 'scanResult'; x: number; y: number; count: number }
  | { t: 'peek'; x: number; y: number }
  | { t: 'note'; text: string }
  | { t: 'drop'; id: number; x: number; y: number }
  | { t: 'pact'; ship: Revealed }
  | { t: 'current'; dir: number }
  | { t: 'peekResult'; x: number; y: number; ships: Revealed[]; fog: boolean }
  | { t: 'buy'; item: Item }
  /** A fog bank laid over the captain's own waters. Where it lies is theirs alone (an Act); older clients sent x, y. */
  | { t: 'fog'; x?: number; y?: number }
  /** A treasure the tide (or a squall, or a current) carried under one of the captain's own ships: taken at once. */
  | { t: 'claim'; x: number; y: number }
  | { t: 'repair' }
  | { t: 'winds' }
  | { t: 'order'; text: string; reward: number }
  | { t: 'endTurn' }
  /** The other captain let the glass of round `round` run out and their game did not end the turn (a locked phone): it ends now. */
  | { t: 'timeout'; round: number }
  /** A captain strikes their colours and leaves: the other wins at once. */
  | { t: 'resign' }
  /** The other captain has been gone too long: this captain claims the battle. */
  | { t: 'forfeit' }
  | { t: 'reveal'; initial: Placement[]; salt: string; acts: Act[]; final: Ship[] };
/** `r`: the round a turn's action was made in. `at`: when the server took the message in (online only; the same for both). */
export type Msg = Body & { by: 0 | 1; r?: number; at?: number };
/** 2: knows `timeout`. */
export const PROTO = 2;
/** The actions that belong to a turn, stamped with its round so that one arriving after its turn is not taken for the next. */
const TURN_ACTS = new Set<Body['t']>(['attack', 'kraken', 'move', 'undo', 'power', 'scan', 'peek', 'pact', 'current', 'buy', 'fog', 'repair', 'winds', 'bind', 'squall', 'gale', 'sound', 'endTurn']);

export interface Shot { x: number; y: number; result: 'miss' | 'hit' | 'clang'; round: number; sunk?: boolean; /** The blow holed her below the waterline. */ flood?: boolean }
export interface SidePub {
  name: string;
  ready: boolean;
  hash: string;
  shots: Shot[];
  debris: { x: number; y: number; round: number }[];
  sunk: Revealed[];
  spotted: { x: number; y: number; round: number }[];
  scans: { x: number; y: number; count: number; round: number }[];
  /** What this captain's Long Glass showed: a 2×2 patch of the enemy chart, seen for the rest of the turn. */
  peeks?: { x: number; y: number; ships: Revealed[]; fog: boolean; round: number }[];
  /** Rows in which the laden merchantman was seen running under full sail. */
  wakes: { y: number; round: number }[];
  doubloons: number;
  /** Covenant seals held; three summon the Kraken. */
  seals: number;
  items: Item[];
  revealed?: Ship[];
  /** This captain's commander, its main power's uses, and the rounds its cooldown powers were last used. */
  cmd?: Cmd;
  cmdUses?: number;
  galeAt?: number;
  soundAt?: number;
  /** Soundings answered about this captain's fleet: how many squares of a row or column hold a ship. */
  /** The messages this captain's game understands. */
  proto?: number;
  soundings?: { axis: 'row' | 'col'; i: number; count: number; round: number }[];
  /** Squalls this captain has sent against the enemy fleet (public: everyone saw the sky). */
  squalls?: { dir: number; round: number }[];
  /** The Stormcaller's squall also veils his own waters: the enemy's next spyglass or Long Glass sees only spray. */
  veil?: boolean;
}
export interface Treasure { side: 0 | 1; x: number; y: number; value: number; kind: 'gold' | 'seal' }
export interface Pub {
  phase: 'placement' | 'battle' | 'over';
  current: 0 | 1;
  ap: number;
  round: number;
  winner: 0 | 1 | null;
  /** An attack or scan is waiting for the defender's answer. */
  pending: boolean;
  /** Online: the server's time when the turn began (moved on by every wait for an answer), and when the open question was asked. */
  turnAt?: number;
  askedAt?: number;
  windsUsed: boolean;
  /** Where the wind blows this round (a heading: 0 east, 1 south, 2 west, 3 north), or -1 in a flat calm. */
  wind?: number;
  /** Each captain may seal one blood pact a battle. */
  pacts?: [boolean, boolean];
  /** Treasure owed to a side's waters, waiting for its owner to place it clear of their hidden ships. */
  due?: { id: number; side: 0 | 1; kind: 'gold' | 'seal'; value: number }[];
  dueSeq?: number;
  /** A message in a bottle was already cast this turn. */
  /** Who has cast a bottle since their own turn began: one each, on your turn or, if you forgot, the other's. */
  bottle?: [boolean, boolean];
  /** Every note cast so far, oldest first. */
  notes?: { by: 0 | 1; text: string; round: number }[];
  rng: number;
  sides: [SidePub, SidePub];
  treasures: Treasure[];
  mode: Mode;
  /** Convoy only: which captain drew the Admiral; the other is the Corsair. */
  admiral: 0 | 1 | null;
  /** Crates still aboard the merchantman. */
  cargo: number;
  /** Each captain's once-a-battle power has been spent. */
  power: [boolean, boolean];
  /** Column of the merchantman as revealed by Dead Reckoning. */
  reckon?: { col: number; round: number };
  /** The Kraken, while it holds a patch of `side`'s waters. `left` strikes remain. */
  kraken?: { side: 0 | 1; x: number; y: number; left: number; struck?: XY[]; linger?: number };
  /** The round the maelstrom swallows its next ring (default: round 20, then every other round). */
  nextRing?: number;
  /** Cells the Kraken is striking right now, awaiting the defender's answer. */
  strike?: XY[];
  /** A storm front over `rows` rows from `row` (three, or one once the maelstrom has shrunk the charts): no shots or spyglasses there. */
  storm?: { row: number; until: number; rows?: number };
  /** Outer rings of the chart swallowed by the maelstrom. */
  ring: number;
  /** The points the current captain's last move cost, while it may still be taken back (nothing else done since,
   *  and it left nothing on the chart: no treasure, wreckage or wake). */
  undo?: number;
  /** The last tide, for the log. */
  tide?: { dx: number; dy: number; round: number };
  /** How the battle ended. */
  reason?: 'fleet' | 'plunder' | 'home' | 'season' | 'resign' | 'forfeit';
}
/** Rounds until the maelstrom swallows its next ring (1 = at the start of the next round), or null once spent or
 *  outside the classic battle. */
export function maelstromIn(p: Pub): number | null {
  if (p.mode === 'convoy' || p.ring >= MAELSTROM_MAX_RING || p.phase === 'over') return null;
  if (p.nextRing !== undefined) return Math.max(1, p.nextRing - p.round);
  let next = Math.max(MAELSTROM_ROUND, p.round + 1);
  if (next % 2) next++;
  return next - p.round;
}
export const inStorm = (p: Pub, y: number) => !!p.storm && y >= p.storm.row && y < p.storm.row + (p.storm.rows ?? 3);
/** Seals the Kraken asks of this captain: two for the Deepspeaker, three for anyone else. */
export const krakenSeals = (s: SidePub) => (s.cmd === 'deepspeaker' ? DEEP.seals : KRAKEN_SEALS);
/** What the quartermaster charges this captain: the Spymaster pays more for glasses. */
export const price = (s: SidePub, it: Item) => ITEMS[it].price + (s.cmd === 'spymaster' && (it === 'spyglass' || it === 'longglass') ? 10 : 0);
/** Items a commander forswears: no glasses for the Gunmaster, no currents for the Tidewarden. */
export const mayBuy = (s: SidePub, it: Item) => !(s.cmd === 'gunmaster' && it === 'longglass') && !(s.cmd === 'stormcaller' && it === 'winds');
/** Water the maelstrom has not yet swallowed: the only place worth a shot. */
export const afloat = (p: Pub, x: number, y: number) => inBoard(x, y) && safe(p.ring, x, y);
export const roleOf = (p: Pub, who: 0 | 1): Role => (p.admiral === null ? 'classic' : p.admiral === who ? 'admiral' : 'corsair');

const COST: Record<AttackSrc, number> = { shot: 1, broadside: 2, chain: 2, fireship: 2, double: 2 };
export const attackCost = (src: AttackSrc) => COST[src];

export function newPub(seed: number, mode: Mode = 'classic'): Pub {
  useBoard(mode === 'blitz');
  const side = (): SidePub => ({ name: '', ready: false, hash: '', shots: [], debris: [], sunk: [], spotted: [], scans: [], wakes: [], doubloons: START_DOUBLOONS, seals: 0, items: [] });
  return { phase: 'placement', current: 0, ap: AP_PER_TURN, round: 1, winner: null, pending: false, windsUsed: false, rng: seed >>> 0 || 1, sides: [side(), side()], treasures: [],
    mode, admiral: mode === 'convoy' ? ((((seed >>> 0) >> 3) & 1) as 0 | 1) : null, cargo: CRATES, power: [false, false], ring: 0, wind: ((seed >>> 0) >> 5) & 3, pacts: [false, false] };
}

function rand(p: Pub): number {
  let t = (p.rng = (p.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Treasure surfaces in a side's waters. Only its owner knows where their ships lie, so the owner places it
 *  (on the first free square of a sequence drawn from their secret salt) and the place is checked at the end. */
function spawnTreasure(p: Pub, side: 0 | 1, kind: 'gold' | 'seal' = 'gold') {
  const owed = (p.due || []).filter((d) => d.side === side && d.kind === kind).length;
  if (p.treasures.filter((t) => t.side === side && t.kind === kind).length + owed >= (kind === 'gold' ? 3 : 1)) return;
  const id = (p.dueSeq = (p.dueSeq || 0) + 1);
  (p.due ??= []).push({ id, side, kind, value: kind === 'seal' ? 0 : [20, 30, 40][Math.floor(rand(p) * 3)] });
}

/** Where `side` must place owed treasure `id`: the first square of their salted sequence that is on the chart,
 *  inside the maelstrom, and clear of their ships (sunk or afloat), their treasure and their wrecks. */
export function dropSquare(p: Pub, side: 0 | 1, id: number, salt: string, ships: Ship[]): XY | null {
  // Every hull counts, afloat or sunk: a ship may go down while her captain is still answering the same message, and
  // the check must not depend on which came first.
  const taken = (x: number, y: number) => ships.some((s) => shipCells(s).some(([a, b]) => a === x && b === y))
    || p.treasures.some((t) => t.side === side && t.x === x && t.y === y)
    || p.sides[side].sunk.some((s) => shipCells(s).some(([a, b]) => a === x && b === y));
  for (let k = 0; k < 400; k++) {
    let h = 2166136261;
    for (const ch of `${salt}:${id}:${k}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    h >>>= 0;
    const x = h % N, y = Math.floor(h / N) % N;
    if (safe(p.ring, x, y) && !taken(x, y)) return [x, y];
  }
  return null;
}

/**
 * The Kraken lashes three squares of its 3×3 patch, chosen at random (the same for both captains); the defender
 * must answer. Its second strike picks among the squares it has not lashed yet, and never drowned water.
 */
function strike(p: Pub) {
  const k = p.kraken!, cells: XY[] = [];
  for (let y = k.y - 1; y <= k.y + 1; y++) for (let x = k.x - 1; x <= k.x + 1; x++)
    if (afloat(p, x, y) && !k.struck?.some(([a, b]) => a === x && b === y)) cells.push([x, y]);
  while (cells.length > 3) cells.splice(Math.floor(rand(p) * cells.length), 1);
  (k.struck ??= []).push(...cells);
  p.strike = cells;
  p.pending = true;
  k.left--;
}

/** A captain takes treasure `i` from under one of their ships: it pays out. The other captain learns nothing of it. */
function takeTreasure(p: Pub, side: 0 | 1, i: number) {
  const t = p.treasures[i], mine = p.sides[side];
  if (t.kind === 'seal') mine.seals++; else mine.doubloons += t.value;
  p.treasures.splice(i, 1);
}

/** The tide carries treasure and seals one cell, all the same way. */
function tide(p: Pub) {
  const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(rand(p) * 4)];
  p.tide = { dx, dy, round: p.round };
  for (const t of p.treasures) {
    const x = t.x + dx, y = t.y + dy;
    if (!inBoard(x, y) || p.treasures.some((o) => o !== t && o.side === t.side && o.x === x && o.y === y)) continue;
    if (p.sides[t.side].sunk.some((s) => shipCells(s).some(([a, b]) => a === x && b === y))) continue;
    t.x = x; t.y = y;
  }
}

/** Record what shots (or the sea) did to `who`'s fleet. `award` pays the attacker. */
function applyResults(p: Pub, who: 0 | 1, results: CellResult[], award: boolean) {
  const mine = p.sides[who], foe = (1 - who) as 0 | 1, attacker = p.sides[foe];
  for (const r of results) {
    mine.shots = mine.shots.filter((s) => s.x !== r.x || s.y !== r.y);
    mine.shots.push({ x: r.x, y: r.y, result: r.r === 'miss' ? 'miss' : r.r === 'clang' ? 'clang' : 'hit', round: p.round, ...(r.r === 'flood' ? { flood: true } : {}) });
    // A ball turned aside falls in open water further on, and shows it for what it is.
    if (r.r === 'clang' && r.skip && skipInReach(r.x, r.y, r.skip[0], r.skip[1])) {
      const [a, b] = r.skip;
      mine.shots = mine.shots.filter((s) => s.x !== a || s.y !== b);
      mine.shots.push({ x: a, y: b, result: 'miss', round: p.round });
    }
    if (award && (r.r === 'hit' || r.r === 'sunk')) attacker.doubloons += attacker.cmd === 'gunmaster' ? 10 : 5;
    if (r.cargo && p.cargo > 0) { p.cargo--; if (award) attacker.doubloons += 30; }
    if (r.r === 'sunk' && r.ship) {
      if (award) attacker.doubloons += 20;
      mine.seals++; // the drowned pay their toll
      mine.sunk.push(r.ship);
      const cs = shipCells(r.ship);
      for (const s of mine.shots) if (cs.some(([a, b]) => a === s.x && b === s.y)) s.sunk = true;
      if (r.ship.kind === 'merchant' && p.phase !== 'over') { p.phase = 'over'; p.winner = foe; p.reason = 'plunder'; }
    }
  }
}

const take = (items: Item[], it: Item) => { const i = items.indexOf(it); if (i >= 0) items.splice(i, 1); return i >= 0; };

/** `who`'s turn is over: the other captain takes the helm, and the sea moves on. */
function passTurn(p: Pub, who: 0 | 1, at?: number) {
  const foe = (1 - who) as 0 | 1;
  p.turnAt = at;
  p.current = foe;
  p.ap = AP_PER_TURN;
  p.windsUsed = false;
  if (p.bottle) p.bottle[foe] = false;
  if (p.current === 0) {
    p.round++;
    // The wind veers each round; one round in five is a flat calm (-1), when no ship gains or loses by it.
    const r = rand(p);
    p.wind = r < 0.2 ? -1 : Math.min(3, Math.floor((r - 0.2) / 0.8 * 4));
    for (const s of p.sides) { s.wakes = s.wakes.filter((w) => p.round - w.round <= 2); }
    if (p.mode === 'convoy' && p.round > SEASON) { p.phase = 'over'; p.winner = (1 - p.admiral!) as 0 | 1; p.reason = 'season'; return; }
    if (p.round % 3 === 1) { spawnTreasure(p, 0); spawnTreasure(p, 1); }
    if (p.round % 4 === 2) { spawnTreasure(p, 0, 'seal'); spawnTreasure(p, 1, 'seal'); }
    if (p.storm && p.round > p.storm.until) p.storm = undefined;
    if (p.round % 5 === 0) tide(p);
    // From round 20 the maelstrom swallows the outer ring of both charts every other round.
    if (p.mode !== 'convoy' && p.ring < MAELSTROM_MAX_RING) {
      const due = p.nextRing ?? (p.round >= MAELSTROM_ROUND && p.round % 2 === 0 ? p.round : Infinity);
      if (p.round >= due) { p.ring++; p.nextRing = p.round + 2; }
    }
    // A storm front: three rows on the open sea, a single row once the maelstrom has shrunk the charts,
    // and always over water that is still afloat.
    if (p.round % 4 === 0) {
      const rows = p.ring > 0 ? 1 : 3, span = N - 2 * p.ring - rows + 1;
      p.storm = { row: p.ring + Math.floor(rand(p) * span), until: p.round + 1, rows };
    }
  }
  // As its victim's turn ends the Kraken strikes a second time, then lets go.
  if (p.kraken && p.kraken.side === who) {
    if (p.kraken.left > 0) strike(p);
    else if (p.kraken.linger && --p.kraken.linger > 0) { /* the Deepspeaker's Kraken holds on another turn */ }
    else p.kraken = undefined;
  }
}

/** Which captain's turn a message closes: its own author's, or the one who let the glass run out. */
export const turnEnder = (m: Msg): 0 | 1 | null => (m.t === 'endTurn' ? m.by : m.t === 'timeout' ? ((1 - m.by) as 0 | 1) : null);

/**
 * A turn's action that arrived too late: the turn it was made in is over (the other captain closed it, or the battle
 * ended), or a question is still open. It changes nothing, for either captain. Older clients do not stamp the turn.
 */
export const late = (p: Pub, m: Msg) => (m.t === 'timeout' ? !calledInTime(p, m)
  : m.r !== undefined && (p.phase !== 'battle' || m.by !== p.current || p.pending || m.r !== p.round));

/** Calling time on the other captain: only on the turn under way, with no question open, and never before the glass is out by the server's clock. */
const calledInTime = (p: Pub, m: Msg & { t: 'timeout' }) => p.phase === 'battle' && m.by !== p.current && !p.pending && m.round === p.round && mayCallTime(p)
  && (m.at === undefined || p.turnAt === undefined || m.at - p.turnAt >= TURN_SECONDS[p.mode] * 1000);

/** Whether both captains' games know how to close a turn the other let run out (older ones do not). */
export const mayCallTime = (p: Pub) => p.sides.every((s) => (s.proto ?? 1) >= 2);

/** Apply one message to the public state. Returns false when the message is not legal right now. */
export function reduce(p: Pub, m: Msg): boolean {
  const was = p.pending, ok = step(p, m);
  // The glass stands still while a question waits for its answer: a captain is not charged for the other's silence.
  if (ok && m.at !== undefined) {
    if (!was && p.pending) p.askedAt = m.at;
    else if (was && !p.pending && p.turnAt !== undefined && p.askedAt !== undefined) p.turnAt += m.at - p.askedAt;
  }
  return ok;
}
function step(p: Pub, m: Msg): boolean {
  const mine = p.sides[m.by], foe = (1 - m.by) as 0 | 1;
  // Striking the colours ends the battle at once, whoever's turn it is, even while the fleets are being placed.
  if (m.t === 'resign') {
    if (p.phase === 'over' || (m.by !== 0 && m.by !== 1)) return false;
    p.phase = 'over'; p.winner = (1 - m.by) as 0 | 1; p.reason = 'resign'; p.pending = false;
    return true;
  }
  // Claiming a battle the other captain walked away from: the claimant wins at once. Each browser offers it only
  // once the other has been gone a while (FORFEIT_SECONDS); like the rest of the log, it is self-reported.
  if (m.t === 'forfeit') {
    if (p.phase === 'over' || (m.by !== 0 && m.by !== 1)) return false;
    p.phase = 'over'; p.winner = m.by; p.reason = 'forfeit'; p.pending = false;
    return true;
  }
  if (m.t === 'drop') {
    const i = (p.due || []).findIndex((d) => d.id === m.id && d.side === m.by);
    if (i < 0 || !inBoard(m.x, m.y) || p.treasures.some((t) => t.side === m.by && t.x === m.x && t.y === m.y)) return false;
    const d = p.due!.splice(i, 1)[0];
    p.treasures.push({ side: d.side, x: m.x, y: m.y, kind: d.kind, value: d.value });
    return true;
  }
  if (m.t === 'ready') {
    if (p.phase !== 'placement' || mine.ready) return false;
    mine.ready = true; mine.hash = m.hash; mine.name = m.name;
    if (m.p) mine.proto = m.p;
    if (m.cmd && p.mode !== 'convoy' && CMDS.includes(m.cmd)) {
      mine.cmd = m.cmd; mine.cmdUses = 0;
      if (m.cmd === 'spymaster') mine.doubloons = 0; // the Spymaster spends on informers, not on stores
    }
    if (p.sides[0].ready && p.sides[1].ready) {
      p.phase = 'battle';
      p.turnAt = m.at;
      for (const s of [0, 1, 0, 1] as const) spawnTreasure(p, s);
    }
    return true;
  }
  if (m.t === 'order') { mine.doubloons += m.reward; return true; }
  if (m.t === 'reveal') { if (p.phase !== 'over') return false; mine.revealed = m.final; return true; }
  if (p.phase !== 'battle') return false;
  if (m.t === 'drowned') {
    applyResults(p, m.by, m.results || [], false);
    if (m.lost && (p.phase as Pub['phase']) !== 'over') { p.phase = 'over'; p.winner = foe; p.reason = 'fleet'; }
    return true;
  }

  if (m.t === 'claim') {
    const i = p.treasures.findIndex((t) => t.side === m.by && t.x === m.x && t.y === m.y);
    if (i < 0) return false;
    takeTreasure(p, m.by, i);
    return true;
  }
  if (m.t === 'soundResult') {
    if (!p.pending || m.by === p.current) return false;
    p.pending = false;
    (mine.soundings ??= []).push({ axis: m.axis, i: m.i, count: m.count, round: p.round });
    return true;
  }
  if (m.t === 'result' || m.t === 'scanResult' || m.t === 'powerResult' || m.t === 'peekResult') {
    if (!p.pending || m.by === p.current) return false;
    p.pending = false;
    if (m.t === 'powerResult') { p.reckon = { col: m.col, round: p.round }; return true; }
    // A new reading replaces any older one of the same waters: only the latest number stays on the chart.
    if (m.t === 'scanResult') { mine.scans = mine.scans.filter((s) => Math.abs(s.x - m.x) > 2 * ZONE || Math.abs(s.y - m.y) > 2 * ZONE); mine.scans.push({ x: m.x, y: m.y, count: m.count, round: p.round }); mine.veil = false; return true; }
    // The answer belongs to the captain who looked (the one whose turn it is).
    if (m.t === 'peekResult') { mine.veil = false; (p.sides[p.current].peeks ??= []).push({ x: m.x, y: m.y, ships: m.ships || [], fog: !!m.fog, round: p.round }); return true; }
    applyResults(p, m.by, m.results || [], true);
    if (p.strike) { p.strike = undefined; if (p.kraken && p.kraken.left <= 0 && !p.kraken.linger) p.kraken = undefined; }
    if (m.lost && (p.phase as Pub['phase']) !== 'over') { p.phase = 'over'; p.winner = foe; p.reason = 'fleet'; }
    return true;
  }

  // The other captain's glass ran out and their game did not end the turn.
  if (m.t === 'timeout') {
    if (late(p, m)) return false;
    p.undo = undefined;
    passTurn(p, p.current, m.at);
    return true;
  }

  // A message in a bottle: one between the start of your turn and the start of your next, at no cost. It changes nothing else.
  if (m.t === 'note') {
    const text = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX);
    if (p.phase !== 'battle' || (m.by !== 0 && m.by !== 1) || p.bottle?.[m.by] || !text) return false;
    (p.bottle ??= [false, false])[m.by] = true;
    (p.notes ??= []).push({ by: m.by, text, round: p.round });
    return true;
  }

  if (m.by !== p.current || p.pending || late(p, m)) return false;
  // Only the very last move may be taken back: anything else the captain does closes it.
  const undo = p.undo;
  p.undo = undefined;
  const spend = (ap: number, item?: Item) => {
    if (p.ap < ap || (item && !mine.items.includes(item))) return false;
    if (item) take(mine.items, item);
    p.ap -= ap;
    return true;
  };
  switch (m.t) {
    case 'attack':
      if (m.src === 'double' && (mine.cmd !== 'gunmaster' || (mine.cmdUses ?? 0) >= CMD_USES.gunmaster)) return false;
      if (!m.cells?.length || m.cells.some(([x, y]) => inStorm(p, y) || !afloat(p, x, y)) || !spend(COST[m.src], m.src === 'fireship' ? 'fireship' : undefined)) return false;
      if (m.src === 'double') mine.cmdUses = (mine.cmdUses ?? 0) + 1;
      p.pending = true;
      return true;
    case 'peek':
      if (!peekFits(m.x, m.y) || inStorm(p, m.y) || inStorm(p, m.y + 1) || mine.cmd === 'gunmaster' || !spend(ITEMS.longglass.ap, 'longglass')) return false;
      p.pending = true;
      return true;
    case 'scan':
      if (!zoneFits(m.x, m.y) || inStorm(p, m.y) || !spend(1, m.src === 'spyglass' ? 'spyglass' : undefined)) return false;
      p.pending = true;
      return true;
    case 'pact': {
      // A blood pact: a damaged ship is given to the deep, and the deep pays two seals (its toll and the pact).
      if ((p.pacts ??= [false, false])[m.by] || !m.ship || mine.cmd === 'deepspeaker' || !spend(1)) return false;
      p.pacts[m.by] = true;
      mine.seals += 2;
      mine.sunk.push(m.ship);
      return true;
    }
    case 'current':
      if (!(m.dir >= 0 && m.dir <= 3) || !spend(ITEMS.current.ap, 'current')) return false;
      return true;
    case 'bind': {
      // The Tidewarden moves the maelstrom's next ring: two rounds later, or one sooner. Twice, from round 14.
      const left = maelstromIn(p);
      if (mine.cmd !== 'tidewarden' || (mine.cmdUses ?? 0) >= CMD_USES.tidewarden || p.round < TIDE.from || left === null || !spend(TIDE.ap)) return false;
      const next = p.round + left;
      p.nextRing = m.delay ? next + 2 : Math.max(p.round + 1, next - 1);
      mine.cmdUses = (mine.cmdUses ?? 0) + 1;
      return true;
    }
    case 'squall':
      // The Stormcaller drives the enemy fleet a square; its captain moves the hidden ships (see Client.react).
      if (mine.cmd !== 'stormcaller' || (mine.cmdUses ?? 0) >= CMD_USES.stormcaller || !(m.dir >= 0 && m.dir <= 3) || !spend(SQUALL_AP)) return false;
      mine.cmdUses = (mine.cmdUses ?? 0) + 1;
      (mine.squalls ??= []).push({ dir: m.dir, round: p.round });
      mine.veil = true;
      p.pending = true; // the enemy answers with the damage of ships driven onto the edge, the rim or each other
      return true;
    case 'gale':
      if (mine.cmd !== 'stormcaller' || p.round - (mine.galeAt ?? -99) < GALE_EVERY || !(m.wind >= 0 && m.wind <= 3) || !spend(1)) return false;
      mine.galeAt = p.round; p.wind = m.wind;
      return true;
    case 'sound':
      if (mine.cmd !== 'spymaster' || p.round - (mine.soundAt ?? -99) < SPY.every || p.round < SPY.from || !(m.i >= 0 && m.i < N) || !spend(SOUND_AP)) return false;
      mine.soundAt = p.round; p.pending = true;
      return true;
    case 'undo':
      if (!undo) return false;
      p.ap += undo;
      return true;
    case 'move': {
      const cost = Math.min(3, Math.max(1, Math.floor(Number(m.ap) || 1)));
      if (!spend(cost)) return false;
      if (!m.treasure && !m.debris?.length && m.wake === undefined && !m.home) p.undo = cost;
      for (const [x, y] of m.debris || []) {
        mine.debris = mine.debris.filter((d) => d.x !== x || d.y !== y);
        mine.debris.push({ x, y, round: p.round });
      }
      if (m.treasure) {
        const [x, y] = m.treasure, i = p.treasures.findIndex((t) => t.side === m.by && t.x === x && t.y === y);
        if (i >= 0) takeTreasure(p, m.by, i);
      }
      if (m.wake !== undefined) mine.wakes.push({ y: m.wake, round: p.round });
      if (m.home && p.admiral === m.by && p.cargo > 0) { p.phase = 'over'; p.winner = m.by; p.reason = 'home'; }
      return true;
    }
    case 'buy': {
      const it = ITEMS[m.item];
      if (!it || mine.doubloons < price(mine, m.item) || mine.items.length >= MAX_ITEMS || !mayBuy(mine, m.item)) return false;
      mine.doubloons -= price(mine, m.item);
      mine.items.push(m.item);
      return true;
    }
    case 'fog':
      if (!spend(ITEMS.fog.ap, 'fog')) return false;
      return true;
    case 'repair':
      return spend(ITEMS.shipwright.ap, 'shipwright');
    case 'kraken':
      if (!afloat(p, m.x, m.y) || mine.seals < krakenSeals(mine) || p.kraken || !spend(3)) return false;
      mine.seals -= krakenSeals(mine);
      // The Deepspeaker's Kraken strikes once, but holds its patch a turn longer.
      p.kraken = mine.cmd === 'deepspeaker' ? { side: foe, x: m.x, y: m.y, left: DEEP.strikes, linger: DEEP.linger } : { side: foe, x: m.x, y: m.y, left: 2 };
      strike(p);
      return true;
    case 'power':
      if (p.mode !== 'convoy' || p.power[m.by] || !spend(1)) return false;
      p.power[m.by] = true;
      if (m.by !== p.admiral) p.pending = true; // Dead Reckoning waits for the Admiral's answer
      return true;
    case 'winds':
      if (p.windsUsed || !spend(0, 'winds')) return false;
      p.windsUsed = true;
      p.ap += 1;
      return true;
    case 'endTurn':
      passTurn(p, m.by, m.at);
      return true;
  }
  return false;
}

export async function commitHash(initial: Placement[], salt: string): Promise<string> {
  const data = new TextEncoder().encode(JSON.stringify(initial.map((s) => [s.id, s.x, s.y, s.dir, s.rev ? 1 : 0])) + salt);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

type FogBank = { x: number; y: number; until: number };
/** What a captain alone knows, as it stood before an action still on its way. */
interface Prior { ships: Ship[]; laden: number; escort: boolean; acts: number; fogs: number }
/** Everything a client must keep to survive a page reload. */
export interface Snapshot { fogs?: FogBank[]; fly?: number; prior?: Prior | null; ring?: number; cmd?: Cmd; ships: Ship[]; initial: Placement[]; salt: string; acts: Act[]; order: Order | null; streak: number; hurt: boolean; count: number; escort: boolean; laden: number }

export class Client {
  pub: Pub;
  ships: Ship[];
  order: Order | null = null;
  log: Msg[] = [];
  /** Called after every applied message. */
  onChange: (m: Msg, ok: boolean, replay: boolean) => void = () => {};
  /** Private notices (orders lapsing or fulfilled). */
  onNote: (text: string) => void = () => {};
  private initial: Placement[] = [];
  private salt = '';
  private acts: Act[] = [];
  private inFlight = 0;
  private skip = 0;
  private streak = 0;
  private hurt = false;
  private revealed = false;
  /** Close Escort is up: the next hit on the merchantman is turned aside. */
  private escort = false;
  /** How many times the merchantman has moved this turn. */
  laden = 0;
  /** The commander this captain chose (Classic, optional). */
  cmd?: Cmd;
  /** Rings of the maelstrom this client has already answered for. */
  private ringSeen = 0;
  /** My ships the maelstrom's current has just driven in towards open sea. */
  onDrift: (ships: Ship[]) => void = () => {};

  constructor(public me: 0 | 1, seed: number, private out: (m: Msg) => void, private rnd: Rnd = Math.random, public name = 'Captain', mode: Mode = 'classic') {
    this.pub = newPub(seed, mode);
    this.ships = randomFleet(rnd, this.role);
  }

  get role(): Role { return roleOf(this.pub, this.me); }
  get merchant(): Ship | undefined { return this.ships.find((s) => s.kind === 'merchant'); }

  get foe(): 0 | 1 { return (1 - this.me) as 0 | 1; }
  get side() { return this.pub.sides[this.me]; }
  get foeSide() { return this.pub.sides[this.foe]; }
  get myTurn() { return this.pub.phase === 'battle' && this.pub.current === this.me; }
  /** True when this captain may act right now with at least `ap` points. */
  can(ap = 0) { return this.myTurn && !this.pub.pending && this.inFlight === 0 && this.pub.ap >= ap; }
  alive(kind: Kind) { return this.ships.some((s) => s.kind === kind && !s.sunk); }
  has(item: Item) { return this.side.items.includes(item); }

  snapshot(): Snapshot {
    return JSON.parse(JSON.stringify({ ships: this.ships, initial: this.initial, salt: this.salt, acts: this.acts, order: this.order, streak: this.streak, hurt: this.hurt, count: this.log.length, escort: this.escort, laden: this.laden, ring: this.ringSeen, cmd: this.cmd, fogs: this.fogBanks, fly: this.inFlight, prior: this.prior }));
  }
  /** Restore private state; the next `count` messages only rebuild the public view. */
  restore(s: Snapshot) {
    this.ships = s.ships; this.initial = s.initial; this.salt = s.salt; this.acts = s.acts; this.order = s.order;
    this.streak = s.streak; this.hurt = s.hurt; this.skip = s.count; this.escort = !!s.escort; this.laden = s.laden || 0; this.ringSeen = s.ring || 0; if (s.cmd) this.cmd = s.cmd;
    this.fogBanks = s.fogs ?? []; this.inFlight = s.fly ?? 0; this.prior = s.prior ?? null;
  }

  /** How many messages this captain has sent: a click that sent one did something. */
  sent = 0;
  private send(b: Body) { this.inFlight++; this.sent++; if (b.t !== 'note') this.undoable = null; this.out({ ...b, by: this.me, ...(TURN_ACTS.has(b.t) ? { r: this.pub.round } : {}) } as Msg); }
  /** My private side of an action, kept until the action is in the log: if my turn was closed first, it never happened. */
  private prior: Prior | null = null;
  private now(): Prior { return { ships: JSON.parse(JSON.stringify(this.ships)) as Ship[], laden: this.laden, escort: this.escort, acts: this.acts.length, fogs: this.fogBanks.length }; }
  private rollback() {
    const was = this.prior;
    this.prior = this.undoable = null;
    if (!was) return;
    this.putBack(was.ships);
    this.laden = was.laden; this.escort = was.escort; this.acts.length = was.acts; this.fogBanks.length = was.fogs;
  }
  /** Restore in place, so anything holding one of my ships still holds the same object. */
  private putBack(ships: Ship[]) {
    for (const s of this.ships) { const b = ships.find((q) => q.id === s.id); if (b) { if (!b.chained) delete s.chained; Object.assign(s, b); } }
  }
  /** My fleet as it lay before my last move, while that move may still be taken back. */
  private undoable: { ships: Ship[]; laden: number } | null = null;
  /** Whether my last move can be taken back now. */
  canUndo() { return !!this.undoable && this.can() && !!this.pub.undo; }
  /** Take back my last move: the ship goes back where she was and its points return. */
  undo(): boolean {
    if (!this.canUndo()) return false;
    const was = this.undoable!;
    this.prior = this.now();
    this.putBack(was.ships);
    this.laden = was.laden;
    this.acts.push({ k: 'undo' });
    this.send({ t: 'undo' });
    return true;
  }

  receive(m: Msg) {
    const ok = reduce(this.pub, m);
    this.log.push(m);
    const replay = this.skip > 0;
    if (m.t === 'reveal' && m.by === this.me) this.revealed = true;
    if (!replay) {
      if (m.by === this.me && this.inFlight > 0) this.inFlight--;
      // An action of mine is in the log: done for good, or too late. And a turn closed by the other captain (or the
      // battle over) leaves behind whatever I had just done that was still on its way.
      if (m.by === this.me && m.r !== undefined) { if (ok) this.prior = null; else this.rollback(); }
      else if (ok && (m.t === 'timeout' || this.pub.phase === 'over')) this.rollback();
    }
    if (replay) this.skip--;
    else if (ok) this.react(m);
    this.onChange(m, ok, replay);
  }

  private newOrder(prev?: Order) {
    this.order = pickOrder(this.pub.round, this.rnd, this.alive('cutter'), prev?.id);
  }
  private fulfil() {
    const o = this.order!;
    this.onNote(`Orders fulfilled: ${o.text} +${o.reward} doubloons.`);
    this.send({ t: 'order', text: o.text, reward: o.reward });
    this.newOrder(o);
  }

  private dropsSent = new Set<number>();
  private react(m: Msg) {
    const p = this.pub, theirs = m.by !== this.me, ender = turnEnder(m);
    const myEnd = ender === this.me, theirEnd = ender === this.foe;
    // The maelstrom swallows another ring, or my turn ends with a ship in swallowed water (strayed there by sail or
    // current): its current drives her in to the nearest open sea. Nothing is damaged and nothing is sent: where my
    // ships lie stays mine. It comes first, before anything I answer, just as the logs are replayed when checked.
    if (p.phase === 'battle' && (p.ring > this.ringSeen || (myEnd && p.ring > 0))) {
      this.ringSeen = p.ring;
      const driven = maelstromPush(this.ships, p.ring, p.treasures.filter((t) => t.side === this.me).map((t): XY => [t.x, t.y]));
      if (driven.length) this.onDrift(driven);
    }
    // Place any treasure owed to my waters, clear of my ships.
    for (const d of p.due || []) {
      if (d.side !== this.me || this.dropsSent.has(d.id)) continue;
      const at = dropSquare(p, this.me, d.id, this.salt, this.ships);
      if (!at) continue;
      this.dropsSent.add(d.id);
      this.send({ t: 'drop', id: d.id, x: at[0], y: at[1] });
    }
    if (m.t === 'ready' && p.phase === 'battle') this.newOrder();
    if (m.t === 'attack' && theirs && m.src === 'double') {
      // Double-shotted: the second ball flies on only if the first one hits.
      const first = resolveAttack(this.ships, m.cells.slice(0, 1), false);
      const hit = first.results.some((c) => c.r === 'hit' || c.r === 'sunk' || c.r === 'flood');
      const second = hit && m.cells[1] ? resolveAttack(this.ships, m.cells.slice(1, 2), false) : null;
      const results = [...first.results, ...(second?.results ?? [])], lost = this.ships.every((s) => s.sunk);
      if (results.some((c) => c.r === 'hit' || c.r === 'sunk')) { this.hurt = true; if (this.order?.id === 'unscathed') this.order.n = 0; }
      this.glance(results, m.cells);
      this.send({ t: 'result', results, chained: false, lost });
    } else if (m.t === 'attack' && theirs) {
      const { shielded, ...r } = resolveAttack(this.ships, m.cells, m.src === 'chain', this.escort);
      if (shielded) this.escort = false;
      if (r.results.some((c) => c.r === 'hit' || c.r === 'sunk')) { this.hurt = true; if (this.order?.id === 'unscathed') this.order.n = 0; }
      this.glance(r.results, m.cells);
      this.send({ t: 'result', ...r });
    }
    if (m.t === 'peek' && theirs) {
      const cells: XY[] = [[m.x, m.y], [m.x + 1, m.y], [m.x, m.y + 1], [m.x + 1, m.y + 1]];
      const fog = this.fogs.some((f) => cells.some(([a, b]) => inZone(f.x, f.y, a, b))) || !!this.side.veil;
      this.send({ t: 'peekResult', x: m.x, y: m.y, ships: fog ? [] : peekShips(this.ships, m.x, m.y), fog });
    }
    if (m.t === 'squall' && theirs) {
      // A squall drives my fleet a square; ships held, blocked, or that would enter drowned water stay put.
      const [fx, fy] = [[1, 0], [0, 1], [-1, 0], [0, -1]][m.dir];
      const before = new Map(this.ships.map((s) => [s.id, `${s.x},${s.y}`]));
      driftFleet(this.ships, m.dir, (s) => this.held(s.id) || shipCells({ ...s, x: s.x + fx, y: s.y + fy }).some(([x, y]) => !safe(p.ring, x, y)));
      // A ship that could not run before the squall is driven onto what stopped her: her leading section is struck.
      const crashed: XY[] = [];
      for (const s of this.ships) {
        if (s.sunk || this.held(s.id) || before.get(s.id) !== `${s.x},${s.y}`) continue;
        crashed.push(shipCells(s).reduce((a, c) => (c[0] * fx + c[1] * fy > a[0] * fx + a[1] * fy ? c : a)));
      }
      const r = resolveAttack(this.ships, crashed, false);
      if (r.results.some((c) => c.r === 'hit' || c.r === 'sunk')) { this.hurt = true; if (this.order?.id === 'unscathed') this.order.n = 0; }
      this.send({ t: 'result', results: r.results, chained: false, lost: r.lost });
    }
    if (m.t === 'sound' && theirs) {
      // A sounding tells how many squares of the line hold a ship still afloat.
      this.send({ t: 'soundResult', axis: m.axis, i: m.i, count: soundCount(this.ships, m.axis, m.i) });
    }
    if (m.t === 'scan' && theirs) {
      const fogged = this.fogs.some((f) => inZone(f.x, f.y, m.x, m.y)) || !!this.side.veil;
      this.send({ t: 'scanResult', x: m.x, y: m.y, count: fogged ? -1 : countScan(this.ships, m.x, m.y) });
    }
    if (m.t === 'result' && theirs && this.order) {
      for (const c of m.results || []) this.streak = c.r === 'hit' || c.r === 'sunk' ? this.streak + 1 : 0;
      const sank = (m.results || []).some((c) => c.r === 'sunk');
      if ((this.order.id === 'sink' && sank) || (this.order.id === 'streak' && this.streak >= 3)) { this.streak = 0; this.fulfil(); }
    }
    if (m.t === 'power' && theirs && this.merchant) this.send({ t: 'powerResult', col: shipCells(this.merchant)[1][0] });
    if (myEnd) { for (const s of this.ships) s.chained = false; this.laden = 0; }
    if (theirEnd) this.escort = false;
    // The Kraken strikes my waters: when it is summoned, and again as my turn ends.
    if (p.strike && p.kraken?.side === this.me && ((m.t === 'kraken' && theirs) || myEnd)) {
      const { shielded, ...r } = resolveAttack(this.ships, p.strike, false, this.escort);
      if (shielded) this.escort = false;
      if (r.results.some((c) => c.r === 'hit' || c.r === 'sunk')) { this.hurt = true; if (this.order?.id === 'unscathed') this.order.n = 0; }
      this.send({ t: 'result', ...r, kraken: true });
    }
    if (theirEnd && this.order && p.phase === 'battle') {
      if (this.order.id === 'unscathed' && !this.hurt && ++this.order.n >= 2) this.fulfil();
      else if (p.round > this.order.deadline) { this.onNote(`Orders lapsed: ${this.order.text}`); this.newOrder(this.order); }
      this.hurt = false;
    }
    // Treasure that came to lie under one of my ships (carried by the tide, or my ship by a squall) is taken at once.
    // Not while a message of mine is still on its way: a move may already be taking it.
    if (p.phase === 'battle' && this.inFlight === 0) {
      const t = p.treasures.find((q) => q.side === this.me && this.ships.some((s) => !s.sunk && shipCells(s).some(([a, b]) => a === q.x && b === q.y)));
      if (t) this.send({ t: 'claim', x: t.x, y: t.y });
    }
    if (p.phase === 'over' && !this.revealed) {
      this.revealed = true;
      this.send({ t: 'reveal', initial: this.initial, salt: this.salt, acts: this.acts, final: this.ships });
    }
  }

  /* ---------- actions ---------- */
  private hashing = false;
  async ready(): Promise<boolean> {
    if (this.pub.phase !== 'placement' || this.side.ready || this.hashing || this.inFlight || !legalPlacement(this.ships)) return false;
    this.initial = this.ships.map(({ id, x, y, dir, rev }) => ({ id, x, y, dir, rev: !!rev }));
    this.salt = Array.from({ length: 16 }, () => Math.floor(this.rnd() * 36).toString(36)).join('');
    this.hashing = true;
    const hash = await commitHash(this.initial, this.salt);
    this.hashing = false;
    this.send({ t: 'ready', p: PROTO, hash, name: this.name, ...(this.cmd ? { cmd: this.cmd } : {}) });
    return true;
  }

  attack(src: Exclude<AttackSrc, 'double'>, x: number, y: number, dir: Dir = 'h'): boolean {
    if (!afloat(this.pub, x, y) || !this.can(COST[src]) || inStorm(this.pub, y)) return false;
    if (src === 'broadside' && !this.alive('line')) return false;
    if (src === 'chain' && !this.alive('frigate')) return false;
    if (src === 'fireship' && !this.has('fireship')) return false;
    this.send({ t: 'attack', src, cells: attackCells(src, x, y, dir).filter(([a, b]) => !inStorm(this.pub, b) && afloat(this.pub, a, b)) });
    return true;
  }

  /** Balls turned aside by plate (or by an escort: the two must look alike) fall in open water the enemy did not know of. */
  private glance(results: CellResult[], cells: XY[]) {
    const p = this.pub, taken = cells.map(([a, b]) => `${a},${b}`);
    for (const r of results) {
      if (r.r !== 'clang') continue;
      const known = (a: number, b: number) => taken.includes(`${a},${b}`) || inStorm(p, b) || !afloat(p, a, b) || this.side.shots.some((s) => s.x === a && s.y === b && p.round - s.round <= 4);
      const at = ricochet(this.ships, r.x, r.y, known, this.rnd);
      if (at) { r.skip = at; taken.push(`${at[0]},${at[1]}`); }
    }
  }

  /** Strike the colours: the battle is lost and over at once (placement or battle). */
  resign(): boolean { if (this.pub.phase === 'over') return false; this.send({ t: 'resign' }); return true; }
  /** Claim the battle: the other captain has left and not come back. */
  claimForfeit(): boolean { if (this.pub.phase === 'over') return false; this.send({ t: 'forfeit' }); return true; }

  /** Close the other captain's turn: their glass has run out and their game has not ended it. */
  callTime(): boolean {
    if (this.pub.phase !== 'battle' || this.myTurn || this.pub.pending || this.inFlight || !mayCallTime(this.pub)) return false;
    this.send({ t: 'timeout', round: this.pub.round });
    return true;
  }

  /** Cast a message in a bottle to the other captain (one a turn). */
  note(text: string): boolean {
    if (this.pub.phase !== 'battle' || this.pub.bottle?.[this.me] || !text.trim()) return false;
    this.send({ t: 'note', text: text.replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX) });
    return true;
  }

  /** Look through the Long Glass at the 2×2 patch of enemy water whose top-left square is (x, y). */
  peek(x: number, y: number): boolean {
    if (this.side.cmd === 'gunmaster') return false;
    if (!peekFits(x, y) || !this.can(ITEMS.longglass.ap) || !this.has('longglass') || inStorm(this.pub, y) || inStorm(this.pub, y + 1)) return false;
    this.send({ t: 'peek', x, y });
    return true;
  }

  scan(x: number, y: number, src: 'cutter' | 'spyglass'): boolean {
    if (!zoneFits(x, y) || !this.can(1) || inStorm(this.pub, y) || (src === 'cutter' ? !this.alive('cutter') : !this.has('spyglass'))) return false;
    this.send({ t: 'scan', x, y, src });
    return true;
  }

  private treasureUnder(id: number): XY | undefined {
    const s = this.ships.find((q) => q.id === id)!;
    const t = this.pub.treasures.find((q) => q.side === this.me && shipCells(s).some(([a, b]) => a === q.x && b === q.y));
    return t ? [t.x, t.y] : undefined;
  }
  /** `from` is where the ship's middle lay before it moved. */
  private moved(id: number, kind: 'sail' | 'turn', debris: XY[], from: XY, before: Prior, ap = 1) {
    const treasure = this.treasureUnder(id), s = this.ships.find((q) => q.id === id)!;
    const extra: { treasure?: XY; wake?: number; home?: true; ap?: number } = {};
    if (ap > 1) extra.ap = ap;
    if (treasure) extra.treasure = treasure;
    if (s.kind === 'merchant') {
      // Under full sail the laden merchantman cannot hide: every move after the first gives away her row.
      if (++this.laden >= 2) extra.wake = from[1];
      if (shipCells(s).some(([x]) => x === N - 1)) extra.home = true;
    }
    this.prior = before;
    this.send({ t: 'move', kind, debris, ...extra });
    // A move that left nothing on the chart may be taken back until anything else is done.
    if (!treasure && !debris.length && extra.wake === undefined && !extra.home) this.undoable = before;
    if (treasure && this.order?.id === 'cutter' && s.kind === 'cutter') this.fulfil();
  }
  private middle(id: number): XY { const s = this.ships.find((q) => q.id === id); return s ? shipCells(s)[Math.floor(s.len / 2)] : [0, 0]; }

  /** True while the Kraken has hold of this ship: it can neither sail nor turn. */
  held(id: number): boolean {
    const k = this.pub.kraken, s = this.ships.find((q) => q.id === id);
    return !!k && k.side === this.me && !!s && !s.sunk && shipCells(s).some(([x, y]) => inKraken(k.x, k.y, x, y));
  }
  /** Every ship gains a square from a fair wind. */
  private get fair() { return true; }
  /** The wind this captain's ships feel: the Stormcaller's are never caught in irons (a head wind counts as calm). */
  windFor(id: number) {
    const w = this.pub.wind, s = this.ships.find((q) => q.id === id);
    return this.side.cmd === 'stormcaller' && s && w !== undefined && w >= 0 && (headingOf(s) + 2) % 4 === w ? -1 : w;
  }
  reach(id: number, delta: 1 | -1 = 1) { return this.can(1) && !this.held(id) ? sailReach(this.ships, id, delta, this.windFor(id), this.fair) : 0; }
  sail(id: number, delta: 1 | -1, steps = this.reach(id, delta)): boolean {
    if (!this.can(1) || this.held(id)) return false;
    const before = this.now(), from = this.middle(id), debris = sailShip(this.ships, id, delta, steps, this.windFor(id), this.fair);
    if (!debris) return false;
    this.acts.push({ k: 'sail', id, delta, steps });
    this.moved(id, 'sail', debris, from, before);
    return true;
  }

  /** What turning this ship `way` costs (see turnCost). */
  turnCost(id: number, way: Way) { const s = this.ships.find((q) => q.id === id); return s ? turnCost(s, way) : 1; }
  canTurn(id: number, way: Way = 'right') { return this.can(this.turnCost(id, way)) && !this.held(id) && canTurnShip(this.ships, id, way); }
  turn(id: number, way: Way = 'right'): boolean {
    const from = this.middle(id), ap = this.turnCost(id, way), before = this.now();
    if (!this.can(ap) || this.held(id) || !turnShip(this.ships, id, way)) return false;
    this.acts.push({ k: 'turn', id, way });
    this.moved(id, 'turn', [], from, before, ap);
    return true;
  }

  /** A blood pact needs a damaged ship that is not the merchantman nor the last afloat, once a battle. */
  canPact(id?: number): boolean {
    if (!this.can(1) || this.pub.pacts?.[this.me] || this.side.cmd === 'deepspeaker') return false;
    const afloat = this.ships.filter((s) => !s.sunk);
    const ok = (s: Ship) => !s.sunk && s.kind !== 'merchant' && s.hits.some(Boolean) && afloat.length > 1;
    return id === undefined ? afloat.some(ok) : afloat.some((s) => s.id === id && ok(s));
  }
  pact(id: number): boolean {
    if (!this.canPact(id)) return false;
    const s = this.ships.find((q) => q.id === id)!;
    this.prior = this.now();
    s.sunk = true; s.chained = false;
    this.send({ t: 'pact', ship: { kind: s.kind, cls: s.cls, len: s.len, x: s.x, y: s.y, dir: s.dir, rev: !!s.rev } });
    return true;
  }

  /** Ride a sea current: the whole fleet drifts one square towards `dir`. */
  current(dir: number): boolean {
    if (!this.can(ITEMS.current.ap) || !this.has('current') || !(dir >= 0 && dir <= 3)) return false;
    this.prior = this.now();
    driftFleet(this.ships, dir, (s) => this.held(s.id));
    this.send({ t: 'current', dir });
    return true;
  }

  canBuy(item: Item) { return this.can() && this.side.doubloons >= price(this.side, item) && this.side.items.length < MAX_ITEMS && mayBuy(this.side, item); }
  buy(item: Item): boolean { if (!this.canBuy(item)) return false; this.send({ t: 'buy', item }); return true; }

  fog(x: number, y: number): boolean {
    if (!inBoard(x, y) || !this.can(ITEMS.fog.ap) || !this.has('fog')) return false;
    this.prior = this.now();
    this.fogBanks.push({ x, y, until: this.pub.round + 2 });
    this.acts.push({ k: 'fog', x, y });
    this.send({ t: 'fog' });
    return true;
  }
  /** My fog banks: where they lie is mine alone. */
  private fogBanks: FogBank[] = [];
  /** My fog banks that still stand. */
  get fogs() { return this.fogBanks.filter((f) => f.until >= this.pub.round); }

  repair(x: number, y: number): boolean {
    if (!this.can(ITEMS.shipwright.ap) || !this.has('shipwright')) return false;
    const at = shipAt(this.ships, x, y);
    if (!at || at.ship.sunk) return false;
    const idx = at.ship.hits[at.idx] ? at.idx : at.ship.hits.indexOf(true);
    const was = this.now();
    if (idx < 0 || !repairShip(this.ships, at.ship.id, idx)) return false;
    this.prior = was;
    this.acts.push({ k: 'repair', id: at.ship.id, idx });
    this.send({ t: 'repair' });
    return true;
  }

  winds(): boolean {
    if (!this.can() || this.pub.windsUsed || !this.has('winds')) return false;
    this.send({ t: 'winds' });
    return true;
  }

  /** Three seals and three action points wake the Kraken under a 3×3 patch of enemy water. */
  canKraken() { return this.can(3) && this.side.seals >= krakenSeals(this.side) && !this.pub.kraken; }

  /* ---------- commanders ---------- */
  private uses() { return this.side.cmdUses ?? 0; }
  canBind() { return this.side.cmd === 'tidewarden' && this.uses() < CMD_USES.tidewarden && this.pub.round >= TIDE.from && maelstromIn(this.pub) !== null && this.can(TIDE.ap); }
  bind(delay: boolean): boolean { if (!this.canBind()) return false; this.send({ t: 'bind', delay }); return true; }
  canSquall() { return this.side.cmd === 'stormcaller' && this.uses() < CMD_USES.stormcaller && this.can(SQUALL_AP); }
  squall(dir: number): boolean { if (!this.canSquall() || !(dir >= 0 && dir <= 3)) return false; this.send({ t: 'squall', dir }); return true; }
  canGale() { return this.side.cmd === 'stormcaller' && this.pub.round - (this.side.galeAt ?? -99) >= GALE_EVERY && this.can(1); }
  gale(wind: number): boolean { if (!this.canGale() || !(wind >= 0 && wind <= 3)) return false; this.send({ t: 'gale', wind }); return true; }
  canSound() { return this.side.cmd === 'spymaster' && this.pub.round - (this.side.soundAt ?? -99) >= SPY.every && this.pub.round >= SPY.from && this.can(SOUND_AP); }
  sound(axis: 'row' | 'col', i: number): boolean { if (!this.canSound() || !(i >= 0 && i < N)) return false; this.send({ t: 'sound', axis, i }); return true; }
  canDouble() { return this.side.cmd === 'gunmaster' && this.uses() < CMD_USES.gunmaster && this.can(2); }
  /** Double-shotted: fire at (x, y); if it hits, a second ball strikes one square further by (dx, dy). */
  double(x: number, y: number, dx: number, dy: number): boolean {
    if (!this.canDouble() || !afloat(this.pub, x, y) || inStorm(this.pub, y)) return false;
    const cells: XY[] = [[x, y]];
    if (afloat(this.pub, x + dx, y + dy) && !inStorm(this.pub, y + dy)) cells.push([x + dx, y + dy]);
    this.send({ t: 'attack', src: 'double', cells });
    return true;
  }
  kraken(x: number, y: number): boolean {
    if (!afloat(this.pub, x, y) || !this.canKraken()) return false;
    this.send({ t: 'kraken', x, y });
    return true;
  }

  /** The captain's once-a-battle power: Close Escort for the Admiral, Dead Reckoning for the Corsair. */
  canPower() { return this.pub.mode === 'convoy' && !this.pub.power[this.me] && this.can(1); }
  power(): boolean {
    if (!this.canPower()) return false;
    if (this.role === 'admiral') { this.prior = this.now(); this.escort = true; }
    this.send({ t: 'power' });
    return true;
  }

  endTurn(): boolean { if (!this.can()) return false; this.send({ t: 'endTurn' }); return true; }
}
