// Network sessions over Firebase Realtime Database (free Spark plan, no server code).
// A room is an append-only log of messages; both captains replay it in key order.
import { FirebaseApp, initializeApp } from 'firebase/app';
import { browserLocalPersistence, browserSessionPersistence, connectAuthEmulator, getAuth, setPersistence, signInAnonymously } from 'firebase/auth';
import { Database, DatabaseReference, connectDatabaseEmulator, endAt, get, getDatabase, goOffline, goOnline, limitToFirst, onChildAdded, onChildChanged, onDisconnect, onValue, orderByChild, orderByValue, push, query, ref, remove, runTransaction, serverTimestamp, set, update } from 'firebase/database';
import { Mode, Msg } from '../game/engine';
import { Session } from './session';

const env = import.meta.env;
export const firebaseConfigured = !!env.VITE_FIREBASE_DATABASE_URL || !!env.VITE_FIREBASE_EMULATOR;

/** The project's settings (the same for the game's rooms and for players' accounts). */
export const firebaseOptions = () => ({
  apiKey: env.VITE_FIREBASE_API_KEY || 'demo-key',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'demo-sunken-covenant',
  appId: env.VITE_FIREBASE_APP_ID,
  databaseURL: env.VITE_FIREBASE_DATABASE_URL || 'http://127.0.0.1:9000/?ns=demo-sunken-covenant',
});
export const useEmulator = !!env.VITE_FIREBASE_EMULATOR;

let app: FirebaseApp | undefined, db: Database, uid = '';
/** On a phone the seat belongs to the browser rather than the tab: phones drop tabs, and the captain comes back in a new one. */
let lasting = false;
export const keepSeat = () => { lasting = true; };
/** Back from another app: the old link may be dead without knowing it, so it is made again rather than waited for. */
export const relink = () => { if (app) { goOffline(db); goOnline(db); } };
async function connect(): Promise<void> {
  if (app) return;
  const emu = !!env.VITE_FIREBASE_EMULATOR;
  app = initializeApp(firebaseOptions());
  const auth = getAuth(app);
  db = getDatabase(app);
  if (emu) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectDatabaseEmulator(db, '127.0.0.1', 9000);
  }
  // Each tab is its own captain: with the default (shared) persistence, two tabs of one browser were
  // the same player, and a second tab joining a room took the host's own seat. A tab keeps its identity
  // across reloads, so a captain can still return to a battle in progress.
  await setPersistence(auth, lasting ? browserLocalPersistence : browserSessionPersistence);
  uid = (await signInAnonymously(auth)).user.uid;
}

/** Write one error report under errors/<day> (write-only; the rules check its shape and size). */
export async function reportError(r: { kind: string; msg: string; stack?: string; v: string; ua: string; lang: string }) {
  if (!firebaseConfigured) return;
  await connect();
  const day = new Date().toISOString().slice(0, 10);
  await push(ref(db, `errors/${day}`), { ...r, t: serverTimestamp() });
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');

/** A message as the log keeps it. */
type Row = Record<string, unknown> & { uid: string; ts: number };

class FirebaseSession implements Session {
  private unsub: (() => void)[] = [];
  /** My messages the server has not confirmed yet, by key; kept in the browser too, so a page closed meanwhile sends them when it is back. */
  private out = new Map<string, Msg>();
  /** Those already on their way: what the log shows of each, and whether that carries the server's own time. */
  private flying = new Map<string, { v: Row | null; exact: boolean }>();
  private heard = new Set<string>();
  private cb: (m: Msg) => void = () => {};
  private skew = 0;
  /** The second captain has sat down (always so for the guest). */
  seated = true;
  /**
   * `stranger`: a room from the quick match, between captains who do not know each other (set phrases in bottles,
   * names screened). `foe` is the other captain's uid when this one knows it (a guest knows the host).
   */
  constructor(public code: string, public me: 0 | 1, public seed: number, public mode: Mode, public stranger = false, private foe = '') {}
  private at(path: string) { return ref(db, `rooms/${this.code}/${path}`); }

  private get outKey() { return `tsc:out:${this.code}:${this.me}`; }
  private keepOut() { try { if (this.out.size) localStorage.setItem(this.outKey, JSON.stringify([...this.out])); else localStorage.removeItem(this.outKey); } catch { /* storage unavailable */ } }
  now() { return Date.now() + this.skew; }

  // Each message is stamped by the server. Push keys follow each sender's own clock, so two
  // computers with different clocks would otherwise replay the log in the wrong order.
  send(m: Msg) {
    const key = push(this.at('log')).key!;
    this.out.set(key, JSON.parse(JSON.stringify(m)));
    this.keepOut();
    void this.write(key);
  }
  /**
   * Put one message in the log. The database shows a captain their own message at once, before the server has it; but
   * the other captain may have got in first (a turn closed while this phone was asleep), and both must read the log in
   * the same order. So my own message counts only once the server has taken it, in its place.
   */
  private async write(key: string) {
    this.flying.set(key, { v: null, exact: false });
    const at = this.at(`log/${key}`);
    try { await set(at, { ...this.out.get(key)!, uid, ts: serverTimestamp() }); this.landed(key); }
    catch {
      // Refused because it is already there (sent just before the link broke): that is as good as taken.
      const v = await get(at).then((s) => s.val() as Row | null, () => null);
      const f = this.flying.get(key);
      if (v && f) { f.v = v; this.landed(key); }
    }
  }
  private landed(key: string) {
    const f = this.flying.get(key);
    if (!f?.v) return;
    this.flying.delete(key);
    this.out.delete(key);
    this.tell(key, f.v);
    this.keepOut();
  }
  private tell(key: string, v: Row) {
    if (this.heard.has(key)) return;
    this.heard.add(key);
    const { uid: _u, ts, ...rest } = v, m = { ...rest, at: ts } as unknown as Msg;
    // The database drops empty arrays; put them back.
    if (m.t === 'move') m.debris ||= [];
    if (m.t === 'result' || m.t === 'drowned') m.results ||= [];
    if (m.t === 'reveal') { m.acts ||= []; m.initial ||= []; m.final ||= []; }
    if (m.t === 'peekResult') m.ships ||= [];
    this.cb(m);
  }

  listen(cb: (m: Msg) => void, onPresence?: (online: boolean) => void) {
    this.cb = cb;
    const log = query(this.at('log'), orderByChild('ts'));
    try { for (const [k, m] of JSON.parse(localStorage.getItem(this.outKey) || '[]') as [string, Msg][]) if (!this.out.has(k)) this.out.set(k, m); } catch { /* nothing kept */ }
    const left = [...this.out.keys()].filter((k) => !this.flying.has(k));
    this.unsub.push(onChildAdded(log, (snap) => {
      const key = snap.key!, v = snap.val() as Row, f = this.flying.get(key);
      if (f) { f.v = v; return; }
      // Mine from before a reload, and it did arrive.
      if (this.out.delete(key)) this.keepOut();
      // One of mine the server took before this one, whose receipt is still on its way.
      for (const [k, q] of [...this.flying]) if (q.exact && q.v && q.v.ts < v.ts) this.landed(k);
      this.tell(key, v);
    }));
    this.unsub.push(onChildChanged(log, (snap) => { const f = this.flying.get(snap.key!); if (f) { f.v = snap.val() as Row; f.exact = true; } }));
    // What a page closed too soon left unsent: once the log has been read, whatever is not in it goes now.
    if (left.length) void get(log).then(() => { for (const k of left) if (this.out.has(k) && !this.flying.has(k)) void this.write(k); }).catch(() => { /* gone */ });
    this.unsub.push(onValue(ref(db, '.info/serverTimeOffset'), (s) => { this.skew = Number(s.val()) || 0; }));
    // Presence: the server clears it if this browser drops off, and the database reconnects by itself, so it must be
    // written again every time the link comes back. Written only once, a short blip (a phone locking, the wifi
    // hiccuping) left the other captain seeing this one as gone for good while both played on.
    const mine = this.at(`presence/${this.me}`);
    this.unsub.push(onValue(ref(db, '.info/connected'), (s) => {
      if (s.val() !== true) return;
      void onDisconnect(mine).remove().then(() => set(mine, true));
    }));
    this.unsub.push(() => void remove(mine));
    if (onPresence) this.unsub.push(onValue(this.at(`presence/${1 - this.me}`), (s) => onPresence(s.exists())));
  }

  /** Resolves once a second captain has joined the room. */
  guest(): Promise<void> {
    return new Promise((res) => {
      const stop = onValue(this.at('meta/guest'), (s) => { if (s.exists()) { stop(); res(); } });
      this.unsub.push(stop);
    });
  }

  /* ---------- the rematch ---------- */
  /** Ask for a rematch: this captain's flag in the finished room. */
  askRematch() { return set(this.at(`rematch/${this.me}`), true); }
  /**
   * Follow the rematch: who has asked, and the new room once it is open. Returns a function that stops watching.
   */
  watchRematch(cb: (r: { mine: boolean; theirs: boolean; next: string | null }) => void) {
    let flags: Record<string, boolean> = {}, next: string | null = null;
    const tell = () => cb({ mine: !!flags[this.me], theirs: !!flags[1 - this.me], next });
    const a = onValue(this.at('rematch'), (s) => { flags = s.val() || {}; tell(); });
    const b = onValue(this.at('next'), (s) => { next = s.exists() ? String(s.val()) : null; tell(); });
    const stop = () => { a(); b(); };
    this.unsub.push(stop);
    return stop;
  }
  /**
   * Both captains want a rematch: the one who moved second opens the new room (and so moves first in it), then
   * points the old room at it for the other captain to follow.
   */
  async openRematch(): Promise<FirebaseSession> {
    // Strangers keep their rematch room reserved for each other, like the first.
    const room = await createRoom(this.mode, this.stranger && this.foe ? this.foe : undefined);
    await set(this.at('next'), room.code);
    return room;
  }

  /**
   * Each captain marks the room done as they leave the battle report (back to port, or on to a rematch); the second
   * to do so deletes the room, so finished battles do not pile up in the database. Rooms left open are swept after
   * a day.
   */
  finished() {
    this.out.clear(); this.keepOut();
    void set(this.at(`done/${this.me}`), true).then(async () => {
      const done = (await get(this.at('done'))).val() || {};
      if (done[0] && done[1]) await update(ref(db), { [`rooms/${this.code}`]: null, [`roomsByAge/${this.code}`]: null });
    }).catch(() => { /* the other captain got there first */ });
  }

  /** Take back a room no one has joined yet (the quick match's rival never came). */
  async abandon() {
    this.close();
    await update(ref(db), { [`rooms/${this.code}`]: null, [`roomsByAge/${this.code}`]: null }).catch(() => { /* already joined, or gone */ });
  }

  close() { for (const u of this.unsub) u(); this.unsub = []; }
}

/** A room older than a day is abandoned: anyone signed in may clear it (the rules check its age). */
const DAY = 24 * 60 * 60 * 1000;
let swept = false;
/** Clear a few abandoned rooms, once per visit. Each visitor sweeps a little, so no server is needed. */
async function sweep() {
  if (swept) return;
  swept = true;
  try {
    const old = await get(query(ref(db, 'roomsByAge'), orderByValue(), endAt(Date.now() - DAY - 60_000), limitToFirst(25)));
    const gone: Record<string, null> = {};
    old.forEach((s) => { gone[`rooms/${s.key}`] = null; gone[`roomsByAge/${s.key}`] = null; });
    if (Object.keys(gone).length) await update(ref(db), gone);
  } catch { /* nothing to sweep, or someone else swept first */ }
}
export type { FirebaseSession };

/** Open a room. With `invite`, only that captain may take the second seat (a quick match between strangers). */
export async function createRoom(mode: Mode, invite?: string): Promise<FirebaseSession> {
  await connect();
  for (let tries = 0; tries < 6; tries++) {
    const code = newCode(), seed = Math.floor(Math.random() * 2 ** 31);
    try {
      await set(ref(db, `rooms/${code}/meta`), { host: uid, seed, mode, created: serverTimestamp(), ...(invite ? { invite } : {}) });
      // The room's age, kept apart so abandoned rooms can be found without reading any battle.
      await set(ref(db, `roomsByAge/${code}`), serverTimestamp());
      void sweep();
      const s = new FirebaseSession(code, 0, seed, mode, !!invite, invite ?? '');
      s.seated = false;
      return s;
    } catch { /* code taken: try another */ }
  }
  throw new Error('Could not open a room. Try again.');
}

/** Join a room, or take your seat again after a reload. */
export async function joinRoom(code: string): Promise<FirebaseSession> {
  await connect();
  void sweep();
  const meta = (await get(ref(db, `rooms/${code}/meta`))).val();
  if (!meta) throw new Error('No room with that code, or its battle is over.');
  const mode: Mode = meta.mode === 'convoy' || meta.mode === 'blitz' ? meta.mode : 'classic';
  const stranger = !!meta.invite;
  if (meta.host === uid) { const s = new FirebaseSession(code, 0, meta.seed, mode, stranger, meta.guest || meta.invite || ''); s.seated = !!meta.guest; return s; }
  if (meta.invite && meta.invite !== uid) throw new Error('That room is already full.');
  if (!meta.guest) await set(ref(db, `rooms/${code}/meta/guest`), uid).catch(() => { throw new Error('That room is already full.'); });
  else if (meta.guest !== uid) throw new Error('That room is already full.');
  return new FirebaseSession(code, 1, meta.seed, mode, stranger, meta.host);
}

/* ---------- the quick match: a queue of captains looking for any rival ---------- */
// queue/<mode>/<uid> = { t, name, v[, room] }. A captain who finds someone waiting opens a room reserved for them
// and writes its code into their entry (the rules allow that write once, and only by that room's host); the one
// waiting sees it and joins. A captain who finds no one waits in the queue. Two who started waiting at the same
// moment would wait side by side for ever, so whoever is waiting also watches the queue: the later of the two
// leaves it and claims the earlier. Only captains on the same version of the game are matched.

/** The version a rival must share: the same major and minor (the messages may change between them). */
export const MATCH_VERSION = __APP_VERSION__.split('.').slice(0, 2).join('.');
/** How long a claimed rival has to sit down in the room before the claim is dropped. */
const SEAT_MS = 20_000;
/** An entry older than this may be cleared by anyone (its captain, if still there, simply queues again). */
const QUEUE_STALE_MS = 10 * 60 * 1000;

type Entry = { t: number; name: string; v: string; room?: string };
export interface QuickMatch {
  /** The room, once a rival has sat down; null if the search was called off. */
  done: Promise<FirebaseSession | null>;
  cancel(): void;
}

/** Look for any captain on the same kind of battle. `count` hears how many others are waiting. */
export function quickMatch(mode: Mode, name: string, count: (n: number) => void): QuickMatch {
  const m = new Matcher(mode, name.slice(0, 20) || 'Captain', count);
  return { done: m.done, cancel: () => m.cancel() };
}

class Matcher {
  done: Promise<FirebaseSession | null>;
  private settle!: (s: FirebaseSession | null) => void;
  private fail!: (e: Error) => void;
  /** idle: neither queued nor claiming; waiting: in the queue; busy: claiming, joining or queueing; over: done. */
  private state: 'idle' | 'waiting' | 'busy' | 'over' = 'idle';
  private entries: { uid: string; e: Entry }[] = [];
  private myT = 0;
  private stops: (() => void)[] = [];
  private hosting: FirebaseSession | null = null;

  constructor(private mode: Mode, private name: string, private count: (n: number) => void) {
    this.done = new Promise((res, rej) => { this.settle = res; this.fail = rej; });
    void this.begin().catch((e) => this.end(null, e));
  }
  /** A getter, so a check after an await reads the state as it is then. */
  private get over() { return this.state === 'over'; }
  private mine(): DatabaseReference { return ref(db, `queue/${this.mode}/${uid}`); }

  private async begin() {
    await connect();
    if (this.over) return;
    void sweepQueue(this.mode);
    // The queue, oldest first: how many are waiting, and whom to claim.
    this.stops.push(onValue(query(ref(db, `queue/${this.mode}`), orderByChild('t'), limitToFirst(25)), (snap) => {
      const list: { uid: string; e: Entry }[] = [];
      snap.forEach((c) => { list.push({ uid: c.key!, e: c.val() }); });
      this.entries = list;
      this.count(list.filter((x) => x.uid !== uid && !x.e.room && x.e.v === MATCH_VERSION).length);
      this.kick();
    }, (e) => this.end(null, e)));
    // My own entry: a room written into it means someone has claimed me; an entry swept away is put back.
    this.stops.push(onValue(this.mine(), (snap) => {
      if (this.state !== 'waiting') return;
      const e = snap.val() as Entry | null;
      if (e?.room) this.run(() => this.accept(e.room!));
      else if (!e) { this.state = 'idle'; this.kick(); }
    }));
  }

  /** Rivals to claim: others waiting on this version, unclaimed; while I wait, only those who came before me. */
  private rivals() {
    return this.entries.filter(({ uid: u, e }) => u !== uid && !e.room && e.v === MATCH_VERSION
      && (this.state !== 'waiting' || e.t < this.myT || (e.t === this.myT && u < uid)));
  }

  private run(f: () => Promise<void>) {
    this.state = 'busy';
    f().catch((e) => this.end(null, e));
  }
  /** Something changed: claim a rival if there is one, or queue if not. */
  private kick() {
    if (this.state === 'busy' || this.over) return;
    const rivals = this.rivals();
    if (this.state === 'idle') this.run(() => (rivals.length ? this.claimAny() : this.enqueue()));
    else if (rivals.length) this.run(() => this.leaveThenClaim());
  }

  private async enqueue() {
    await set(this.mine(), { t: serverTimestamp(), name: this.name, v: MATCH_VERSION });
    await onDisconnect(this.mine()).remove();
    if (this.over) return void this.leaveQueue();
    // A rival may have claimed me already, before I was listening as one waiting.
    const e = (await get(this.mine())).val() as Entry | null;
    if (this.over) return;
    if (e?.room) return this.accept(e.room);
    if (!e) { this.state = 'idle'; return this.kick(); }
    this.myT = Number(e.t) || Date.now();
    this.state = 'waiting';
    this.kick();
  }

  /** Step out of the queue, unless a rival claimed me in the meantime (then join them instead). */
  private async leaveThenClaim() {
    const r = await runTransaction(this.mine(), (cur: Entry | null) => (cur?.room ? undefined : null), { applyLocally: false });
    const room = (r.snapshot.val() as Entry | null)?.room;
    if (!r.committed && room) return this.accept(room);
    await this.claimAny();
  }

  private async claimAny() {
    for (const { uid: rival } of this.rivals()) {
      if (this.over) return;
      const s = await this.claim(rival);
      if (s) return this.end(s);
    }
    if (this.over) return;
    await this.enqueue();
  }

  /** Open a room reserved for `rival`, tell them, and wait for them to sit down. */
  private async claim(rival: string): Promise<FirebaseSession | null> {
    const room = await createRoom(this.mode, rival);
    this.hosting = room;
    try { await set(ref(db, `queue/${this.mode}/${rival}/room`), room.code); }
    catch { this.hosting = null; await room.abandon(); return null; } // someone else claimed them first, or they left
    const seated = await Promise.race([room.guest().then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), SEAT_MS))]);
    this.hosting = null;
    if (seated && !this.over) return room;
    await room.abandon();
    return null;
  }

  /** A rival claimed me: leave the queue and take the seat they kept. */
  private async accept(code: string) {
    await this.leaveQueue();
    try { this.end(await joinRoom(code)); }
    catch { if (!this.over) { this.state = 'idle'; this.kick(); } } // the room was given up: look again
  }

  private async leaveQueue() {
    await onDisconnect(this.mine()).cancel().catch(() => {});
    await remove(this.mine()).catch(() => {});
  }

  cancel() {
    if (this.over) return;
    const room = this.hosting;
    this.end(null);
    void room?.abandon();
  }

  private end(s: FirebaseSession | null, err?: Error) {
    if (this.over) { s?.close(); return; }
    this.state = 'over';
    for (const f of this.stops) f();
    this.stops = [];
    void this.leaveQueue();
    if (err) this.fail(err instanceof Error ? err : new Error(String(err))); else this.settle(s);
  }
}

/** Clear queue entries left long ago (a closed tab whose disconnect never reached the database). */
async function sweepQueue(mode: Mode) {
  try {
    const old = await get(query(ref(db, `queue/${mode}`), orderByChild('t'), endAt(Date.now() - QUEUE_STALE_MS - 60_000), limitToFirst(10)));
    const gone: Record<string, null> = {};
    old.forEach((s) => { gone[`queue/${mode}/${s.key}`] = null; });
    if (Object.keys(gone).length) await update(ref(db), gone);
  } catch { /* nothing to sweep */ }
}
