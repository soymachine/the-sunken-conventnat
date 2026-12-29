// Anonymous statistics: how many people play, whether they finish a battle and whether they come back.
// There is no identifier for a player. The browser keeps its own small tally (the day of the first visit, how many
// battles it has fought) and sends only the answer: "a visit, seven days after the first", "battle number 2 begins".
// Adding those up gives the funnel and the return rate without following anybody. See docs/analytics.md.
//
// Events go by plain HTTP to the Realtime Database under stats/<day>, which anyone may add to and only administrators
// may read. Not through the Firebase SDK: that would open a connection and an anonymous identity for every visitor,
// even those who only play the machine.
import { firebaseConfigured, firebaseOptions, useEmulator } from './firebase';
import { getLang } from '../ui/i18n';
import { Tally, dayNumber, source, visit } from '../stats/tally';

export type Vs = 'machine' | 'friend' | 'quick';
type Fields = Record<string, string | number | boolean>;

const KEY = 'tsc:stats', CHOICE = 'tsc:stats-choice', MAX_EVENTS = 150;

/* ---------- the player's choice ---------- */
/** Whether statistics are sent: the choice made in Settings, or else the browser's own "do not track me" signals. */
export function statsOn(): boolean {
  try { const c = localStorage.getItem(CHOICE); if (c) return c === 'on'; } catch { return false; } // no storage: nothing could be counted right
  const n = navigator as Navigator & { globalPrivacyControl?: boolean };
  return !(n.globalPrivacyControl || n.doNotTrack === '1');
}
/** `here`: from the game itself, whose visit then counts at once (not from the statistics desk). */
export function setStats(on: boolean, here = true) {
  try { localStorage.setItem(CHOICE, on ? 'on' : 'off'); if (!on) localStorage.removeItem(KEY); } catch { /* storage unavailable */ }
  if (on && here) began();
}

/* ---------- sending ---------- */
// Not from a developer's machine (except against the emulators), nor from browsers driven by a program.
const live = firebaseConfigured && (useEmulator || (!import.meta.env.DEV && !navigator.webdriver));
/** Taken as the page opens: the address changes once a room is opened. */
const cameFrom = source(location.search, location.hash, document.referrer, location.hostname);
let ui = 'desk', sent = 0;

const read = (): Tally | null => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') as Tally | null; } catch { return null; } };
const write = (t: Tally) => { try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* storage unavailable */ } };

function send(k: string, src: string, f: Fields) {
  if (sent++ >= MAX_EVENTS) return;
  const u = new URL(firebaseOptions().databaseURL);
  u.pathname = `/stats/${new Date().toISOString().slice(0, 10)}.json`;
  u.searchParams.set('print', 'silent');
  // `keepalive` lets the last word out as the page closes. A string body needs no preflight request.
  void fetch(u, { method: 'POST', keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer', body: JSON.stringify({ k, src, ui, lang: getLang(), v: __APP_VERSION__, t: { '.sv': 'timestamp' }, ...f }) }).catch(() => { /* not counted */ });
}

/** Run `f` on the tally if statistics are on; what it returns is sent. */
function tell(k: string, f: (t: Tally) => Fields | null) {
  if (!live || !statsOn()) return;
  const t = read() ?? visit(null, dayNumber(Date.now()), cameFrom).tally;
  const out = f(t);
  write(t);
  if (out) send(k, t.src, out);
}

function began() {
  if (!live || !statsOn()) return;
  const { tally, tell: v } = visit(read(), dayNumber(Date.now()), cameFrom);
  write(tally);
  if (v) send('visit', tally.src, v);
}

/** The page has opened (or a page left open sees a new day). */
export function startStats(phone: boolean) {
  ui = phone ? 'phone' : 'desk';
  began();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) began(); });
}

/* ---------- a battle: opened (choosing and placing), begun, over ---------- */
export interface Battle { key: string; mode: string; vs: Vs; seat: 0 | 1; /** An online rematch: its room was not opened from the port. */ again?: boolean }
const about = (b: Battle): Fields => ({ mode: b.mode, vs: b.vs, seat: b.seat, ...(b.again ? { again: true } : {}) });

export const battleOpened = (b: Battle) => tell('open', (t) => {
  if (t.fight === b.key || t.opened > t.n) return null; // a battle taken up again, or a second try at the same one
  t.opened = t.n + 1;
  return { ...about(b), n: t.n + 1 };
});
export const battleBegun = (b: Battle, cmd: string) => tell('fight', (t) => {
  if (t.fight === b.key) return null;
  t.n++; t.fight = b.key; t.at = Date.now();
  return { ...about(b), n: t.n, cmd };
});
/** `how`: win, loss, quit (struck the colours) or left (closed the page, and may yet come back). */
export const battleOver = (b: Battle, how: 'win' | 'loss' | 'quit' | 'left', rounds: number, cmd: string, reason = '') => tell('end', (t) => {
  // Left once at most, and then perhaps finished after all.
  const mark = how === 'left' ? `${b.key}:left` : b.key;
  if (t.fight !== b.key || t.over === b.key || t.over === mark) return null;
  t.over = mark;
  return { ...about(b), n: t.n, how, rounds, cmd, mins: Math.min(600, Math.round((Date.now() - t.at) / 6000) / 10), ...(reason ? { reason } : {}) };
});

export const tutorialOver = (how: 'done' | 'skip' | 'left', step: number) => tell('tutorial', () => ({ how, step }));
/** A search for any rival: whether one was found, and after how many seconds. */
export const searched = (mode: string, found: boolean, secs: number) => tell('seek', () => ({ mode, found, secs: Math.min(3600, Math.round(secs)) }));
/** A room opened for a friend. */
export const roomOpened = (mode: string) => tell('room', () => ({ mode }));
