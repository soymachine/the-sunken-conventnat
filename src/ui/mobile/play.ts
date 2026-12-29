// Playing with a thumb: which chart is in view, which card is open, what is being aimed at. Nothing leaves the ship
// until it is confirmed, except a ship's own moves, which can be taken back.
import { Client, afloat, inStorm } from '../../game/engine';
import type { Msg } from '../../game/engine';
import { N, Ship, ZONE, cellName, clampZone, shipAt, shipCells } from '../../game/rules';
import type { Cell, SeaScene } from '../../render/scene';
import { twoStep } from '../aiming';
import type { Mode } from '../hud';
import { L, MobileHud } from './hud';

type Side = 'own' | 'enemy';
export interface Game {
  client(): Client | null;
  mode(): Mode;
  selected(): Ship | null;
  /** Shots, sinkings and the like are still playing out. */
  busy(): boolean;
  setMode(m: Mode): void;
  /** Carry out the order on a square, exactly as a click on the desk does. */
  act(cell: Cell): void;
  /** What the highlights on the charts point at. */
  point(cell: Cell | null): void;
  deselect(): void;
  /** A touch on my own chart while a ship is at the helm: true when it was one of the squares she can sail to. */
  sailTo(cell: Cell): boolean;
  /** The way a card that lies along a line is turned ('' for the others). */
  arrow(): string;
  /** Which way the wind or the current would go from a square: 0 east, 1 south, 2 west, 3 north. */
  heading(cell: Cell): number;
  canPlace(): boolean;
  /** Lifting, moving and setting down a ship before the battle. */
  lift(cell: Cell): boolean;
  carry(cell: Cell): void;
  drop(): boolean;
  lifted(): boolean;
  refresh(): void;
}

/** Cards played on my own waters; the rest are for the enemy's. */
const OWN = new Set<Mode>(['sail', 'turn', 'fog', 'current', 'gale', 'pact', 'shipwright']);
/** Cards that need no square: they are played from their panel. */
const INSTANT = new Set<Mode>(['power', 'winds', 'bindLater', 'bindSooner']);
/** Cards that choose a side of the chart, and those that read or cover a wide patch. */
const WHOLE = new Set<Mode>(['squall', 'current', 'gale', 'pact']), WIDE = new Set<Mode>(['spy', 'spyglass', 'kraken', 'fog', 'sound']);
const GUNS = new Set<Mode>(['fire', 'broadside', 'chain', 'fireship', 'double']), GLASSES = new Set<Mode>(['spy', 'spyglass', 'longglass', 'sound']);
/** How wide a square should be on the page while aiming: a good touch target, and room to see round it. */
const NEAR = 45, FAR = 32;

export class TouchPlay {
  private aim = twoStep((cell) => this.g.act(cell));
  private side: Side = 'own';
  /** The card taken up from the hand, open in the panel. */
  private card: Mode | null = null;
  private turn = '';
  private camera = '';
  /** The chart to go back to once what drew the view away has played out. */
  private back: Side | null = null;
  private drag: { id: number; x: number; y: number; from: Cell; px: number; moved: boolean } | null = null;
  private ate = false;

  constructor(private g: Game, private hud: MobileHud, private scene: SeaScene, canvas: HTMLCanvasElement) {
    hud.attach({ card: (m) => this.take(m), confirm: () => this.confirm(), cancel: () => this.cancel(), look: (s) => this.choose(s) });
    scene.oneChart('own', hud.free);
    hud.onStage(() => scene.refit());
    hud.tab('own');
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    for (const ev of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(ev, (e) => this.up(e));
    canvas.addEventListener('click', (e) => {
      if (this.ate) { this.ate = false; return; }
      const cell = scene.pick(e);
      if (!cell) return;
      // With both charts in view (a tablet lying down) a touch on the other one turns to it.
      if (cell.side !== this.side) { if (!scene.both || !this.mine || this.c?.pub.phase !== 'battle') return; this.choose(cell.side); }
      this.tap(cell);
    });
    const follow = () => { this.sight(); requestAnimationFrame(follow); };
    requestAnimationFrame(follow);
  }

  private get c() { return this.g.client(); }
  private get mine() { const c = this.c; return !!c && c.can() && !this.g.busy(); }

  /** A new battle: nothing aimed at, and my own chart in view. */
  reset() {
    this.aim.clear(); this.card = null; this.drag = null; this.turn = this.camera = '';
    this.g.point(null);
    this.show('own');
  }

  private show(side: Side) {
    this.side = side; this.hud.tab(side); this.camera = '';
    return this.scene.look(side);
  }
  /** The captain turned to a chart by its tab: what was in hand for the other one goes back. */
  private choose(side: Side) {
    this.drop();
    const m = this.g.mode();
    void this.show(side);
    if (this.c?.pub.phase !== 'battle') return;
    this.g.deselect();
    if (OWN.has(m) !== (side === 'own') && m !== 'fire') this.g.setMode('fire'); else this.g.refresh();
  }
  private drop() { this.aim.clear(); this.card = null; this.g.point(null); }

  /** A card was taken up from the hand. */
  private take(m: Mode) {
    this.drop(); this.g.deselect();
    this.card = m;
    const info = this.hud.card(m);
    // One that cannot be played now only tells why; one that needs no square waits for its button.
    if (info?.why || INSTANT.has(m)) { this.g.refresh(); return; }
    const side: Side = OWN.has(m) ? 'own' : 'enemy';
    if (side !== this.side) void this.show(side);
    this.g.setMode(m);
  }
  private cancel() {
    const had = !!this.aim.target && this.card !== null;
    this.aim.clear(); this.g.point(null); this.g.deselect();
    // From the shot back to its card, and from the card back to the hand.
    if (!had) { this.card = null; if (this.g.mode() !== 'fire') { this.g.setMode('fire'); return; } }
    this.g.refresh();
  }
  private confirm() {
    const m = this.card;
    if (m && INSTANT.has(m)) { this.card = null; this.g.setMode(m); this.g.refresh(); return; }
    if (!this.mine || !this.aim.target || this.check(this.aim.target)) return;
    this.card = null; this.g.point(null);
    this.aim.confirm();
    this.g.refresh();
  }

  private tap(cell: Cell) {
    const c = this.c;
    if (!c) return;
    if (c.pub.phase === 'placement') {
      if (!this.g.canPlace()) return;
      if (!this.g.lifted()) this.g.lift(cell);
      else if (shipAt(c.ships, cell.x, cell.y)?.ship === this.g.selected()) this.g.drop();
      else { this.g.carry(cell); this.g.drop(); }
      return;
    }
    if (c.pub.phase !== 'battle' || !this.mine) return;
    const m = this.g.mode();
    if (cell.side === 'enemy') {
      if (OWN.has(m)) this.g.setMode('fire');
      this.target(cell);
      return;
    }
    if (OWN.has(m) && m !== 'sail' && m !== 'turn') { this.target(cell); return; }
    // The helm: a square she can reach sails her there, a ship takes the helm, open water lets it go.
    if (this.g.sailTo(cell)) return;
    const at = shipAt(c.ships, cell.x, cell.y);
    if (at && !at.ship.sunk) { this.card = null; if (at.ship !== this.g.selected()) this.g.act(cell); return; }
    this.g.deselect(); this.g.refresh();
    const t = c.pub.treasures.find((q) => q.side === c.me && q.x === cell.x && q.y === cell.y);
    if (t) this.hud.log(t.kind === 'seal' ? 'A covenant seal. Sail a ship onto it to take it.' : `Treasure worth ${t.value} doubloons. Sail a ship onto it to collect.`);
  }
  private target(cell: Cell) {
    this.aim.tap(cell); this.g.point(cell); this.g.refresh();
  }

  /* ---------- the finger on the chart: dragging moves the sight (or the ship being laid out), not the page ---------- */
  private down(e: PointerEvent) {
    if (!e.isPrimary) { this.drag = null; return; }
    this.ate = false;
    const cell = this.scene.pick(e), t = this.aim.target;
    if (this.g.canPlace()) {
      const at = cell?.side === 'own' ? shipAt(this.c!.ships, cell.x, cell.y) : null;
      if (cell && at && (!this.g.lifted() || at.ship === this.g.selected())) this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: cell, px: 1, moved: false };
      return;
    }
    if (t && this.mine) this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: t, px: this.scene.cellWidth(), moved: false };
  }
  private move(e: PointerEvent) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    if (this.scene.pinching) { this.drag = null; return; }
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved) {
      if (Math.hypot(dx, dy) < 12) return;
      d.moved = true;
      if (this.g.canPlace() && !this.g.lifted()) this.g.lift(d.from);
    }
    if (this.g.canPlace()) { const cell = this.scene.pick(e); if (cell?.side === 'own') this.g.carry(cell); return; }
    if (!this.aim.target) { this.drag = null; return; }
    const at = { side: d.from.side, x: Math.max(0, Math.min(N - 1, d.from.x + Math.round(dx / d.px))), y: Math.max(0, Math.min(N - 1, d.from.y + Math.round(dy / d.px))) };
    if (at.x !== this.aim.target.x || at.y !== this.aim.target.y) this.target(at);
  }
  private up(e: PointerEvent) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    // The lift that ends a drag is not a touch (the click that follows, if any, is let go).
    if (d.moved) { this.ate = true; setTimeout(() => { this.ate = false; }, 350); if (this.g.canPlace()) this.g.drop(); }
  }

  /* ---------- what is shown ---------- */
  /** Called on every redraw: the panel, the camera and the chart in view follow the game. */
  sync() {
    const c = this.c;
    if (!c) return;
    const m = this.g.mode(), battle = c.pub.phase === 'battle';
    if (this.aim.target && (!battle || (!this.mine && !this.waiting()) || c.pub.ap === 0)) { this.aim.clear(); this.g.point(null); }
    // The card was spent, or can no longer be afforded, and the order fell back to Fire.
    if (this.card && (!battle || !this.hud.card(this.card) || (this.card !== m && !INSTANT.has(this.card) && !this.hud.card(this.card)?.why))) this.card = null;
    if (this.g.selected() && battle) this.card = null;
    this.hud.panel(battle ? this.panel(c, m) : null);
    this.frame(c, m);
    this.settle(c);
  }
  private waiting() { return this.g.busy(); }

  /** Why the order cannot go to that square ('' when it can). */
  private check({ x, y }: Cell): string {
    const c = this.c!, m = this.g.mode(), info = this.hud.card(m);
    if (info?.why) return info.why;
    if ((GUNS.has(m) || m === 'kraken') && !afloat(c.pub, x, y)) return 'That water has gone into the maelstrom: aim inside the chart that remains.';
    const storm = L('The storm lies over that water: no guns or glasses there.', 'La tormenta cubre esas aguas: ahí no hay cañones ni catalejos.');
    if ((GUNS.has(m) || m === 'longglass') && inStorm(c.pub, Math.min(y, m === 'longglass' ? N - 2 : N - 1))) return storm;
    if (m === 'longglass' && inStorm(c.pub, Math.min(y, N - 2) + 1)) return storm;
    if ((m === 'spy' || m === 'spyglass') && inStorm(c.pub, clampZone(y))) return storm;
    if (m === 'pact') { const at = shipAt(c.ships, x, y); if (!at || !c.canPact(at.ship.id)) return 'Pick one of your damaged ships (not the merchantman, nor your last).'; }
    if (m === 'shipwright') { const at = shipAt(c.ships, x, y); if (!at || at.ship.sunk || !at.ship.hits.some(Boolean)) return 'Nothing to repair there.'; }
    return '';
  }

  private panel(c: Client, m: Mode) {
    const t = this.aim.target, open = this.card ?? (t ? m : null);
    if (!open) return null;
    const info = this.hud.card(open);
    if (!info) return null;
    const base = { tool: open, name: info.name, ap: info.ap };
    if (info.why && !t) return { ...base, text: info.help, warn: info.why, turn: '', go: null, ok: false };
    if (INSTANT.has(open)) return { ...base, text: info.help, warn: '', turn: '', go: L('Play it', 'Jugar'), ok: this.mine };
    if (open === 'sail' || open === 'turn') return { ...base, text: L('Touch one of your ships to take her helm.', 'Toca uno de tus barcos para tomar su timón.'), warn: '', turn: '', go: null, ok: false };
    const go = GUNS.has(open) ? L('Fire!', '¡Fuego!') : GLASSES.has(open) ? L('Look', 'Mirar') : L('Play it', 'Jugar');
    // A fire ship burns in a cross: there is nothing to turn.
    const turn = open === 'fireship' ? '' : this.g.arrow();
    if (!t) return { ...base, text: info.help, warn: '', turn, go, ok: false };
    const warn = this.check(t), left = c.pub.ap - Number(info.ap);
    const old = GUNS.has(open) ? c.foeSide.shots.find((s) => s.x === t.x && s.y === t.y) : undefined;
    const note = old ? L(` You already fired there in round ${old.round}.`, ` Ya disparaste ahí en la ronda ${old.round}.`) : '';
    return { ...base, text: `${this.where(open, t)}${note} ${left > 0 ? L(`You will have ${left} action point${left === 1 ? '' : 's'} left.`, `Te ${left === 1 ? 'quedará' : 'quedarán'} ${left} punto${left === 1 ? '' : 's'} de acción.`) : L('It ends your turn.', 'Con esto acaba tu turno.')}`, warn, turn, go, ok: this.mine && !warn };
  }
  /** What will happen, in a line. */
  private where(m: Mode, t: Cell): string {
    const at = cellName(t.x, t.y), z = 2 * ZONE + 1;
    const [to, a] = [['east', 'south', 'west', 'north'], ['el este', 'el sur', 'el oeste', 'el norte']].map((d) => d[this.g.heading(t)]);
    const row = this.g.arrow() === '↕', line = row ? L(`column ${at[0]}`, `la columna ${at[0]}`) : L(`row ${t.y + 1}`, `la fila ${t.y + 1}`);
    switch (m) {
      case 'fire': return L(`One shot at ${at}.`, `Un cañonazo a ${at}.`);
      case 'chain': return L(`Chain shot at ${at}.`, `Bala encadenada a ${at}.`);
      case 'broadside': return L(`Three shots in a line, on ${at}.`, `Tres cañonazos en línea, sobre ${at}.`);
      case 'fireship': return L(`Five squares in a cross, on ${at}.`, `Cinco casillas en cruz, sobre ${at}.`);
      case 'double': return L(`One ball at ${at}; if it hits, it flies on ${this.g.arrow()}.`, `Una bala a ${at}; si impacta, sigue hacia ${this.g.arrow()}.`);
      case 'kraken': return L(`The Kraken rises under the 3×3 patch round ${at}.`, `El Kraken surge bajo las 3×3 casillas en torno a ${at}.`);
      case 'spy': case 'spyglass': { const mid = cellName(clampZone(t.x), clampZone(t.y)); return L(`Count the hulls in the ${z}×${z} patch round ${mid}.`, `Cuenta los cascos en las ${z}×${z} casillas en torno a ${mid}.`); }
      case 'longglass': { const p = cellName(Math.min(t.x, N - 2), Math.min(t.y, N - 2)); return L(`See the 2×2 patch from ${p} until your turn ends.`, `Mira las 2×2 casillas desde ${p} hasta que acabe tu turno.`); }
      case 'sound': return L(`Sound ${line}.`, `Sondea ${line}.`);
      case 'squall': return L(`Their fleet is driven ${to}.`, `Su flota es empujada hacia ${a}.`);
      case 'current': return L(`Your fleet drifts ${to}.`, `Tu flota deriva hacia ${a}.`);
      case 'gale': return L(`The wind will blow ${to}.`, `El viento soplará hacia ${a}.`);
      case 'fog': return L(`Fog over the ${z}×${z} patch round ${at}.`, `Niebla sobre las ${z}×${z} casillas en torno a ${at}.`);
      case 'pact': case 'shipwright': { const s = shipAt(this.c!.ships, t.x, t.y); return s ? L(`Your ${s.ship.cls}.`, `En ${at}.`) : L(`At ${at}.`, `En ${at}.`); }
      default: return at;
    }
  }

  /** Draw near what is being aimed at or steered, and back again. */
  private frame(c: Client, m: Mode) {
    const t = this.aim.target, s = c.pub.phase === 'battle' ? this.g.selected() : null;
    if (t) {
      const key = `t${t.side}${t.x},${t.y},${m}`;
      if (key === this.camera) return;
      this.camera = key;
      if (!WHOLE.has(m)) this.scene.approach(t, WIDE.has(m) ? FAR : NEAR);
      return;
    }
    if (this.g.busy() || c.pub.pending) return; // a shot of mine is on its way: stay to see it fall
    if (s && this.side === 'own') {
      const [x, y] = shipCells(s)[Math.floor(s.len / 2)], key = `s${s.id}:${x},${y}`;
      if (key !== this.camera) { this.camera = key; this.scene.approach({ side: 'own', x, y }, FAR); }
      return;
    }
    if (this.camera && this.camera !== 'whole') void this.scene.look(this.side);
    this.camera = 'whole';
  }

  /** The chart in view as the turn changes hands: the enemy's to fire, mine to watch what comes. */
  private settle(c: Client) {
    if (this.g.busy() || c.pub.phase === 'over') return;
    // Something that played out on the other chart took the view with it: back to the chart of the card in hand, or
    // to the one the captain was looking at.
    const wants: Side | null = this.card && !INSTANT.has(this.card) && !this.hud.card(this.card)?.why ? (OWN.has(this.card) ? 'own' : 'enemy') : null;
    if (wants && wants !== this.side) void this.show(wants);
    else if (this.back) { const to = this.back; setTimeout(() => { if (!this.g.busy() && !this.card && !this.aim.target && !this.g.selected() && c.myTurn && this.side !== to) void this.show(to); }, 700); }
    this.back = null;
    const key = c.pub.phase === 'battle' ? `${c.pub.round}:${c.pub.current}` : 'placement';
    if (key === this.turn) return;
    const first = !this.turn || this.turn === 'placement';
    this.turn = key;
    const side: Side = key !== 'placement' && c.myTurn ? 'enemy' : 'own';
    // A breath first, to see where the last blow fell; and never while something still plays out on this chart.
    const turnTo = () => {
      if (this.turn !== key || this.side === side || this.card || this.aim.target || this.g.selected()) return;
      if (this.g.busy()) setTimeout(turnTo, 300); else void this.show(side);
    };
    setTimeout(turnTo, first ? 0 : 700);
  }
  /** Before something plays out on a chart, bring that chart into view. */
  async follow(m: Msg, mine: boolean) {
    const side: Side | null = /[rR]esult$/.test(m.t) ? (mine ? 'own' : 'enemy') : m.t === 'kraken' ? (mine ? 'enemy' : 'own') : (m.t === 'move' || m.t === 'claim') && mine ? 'own' : null;
    if (side && side !== this.side && this.c?.myTurn && m.t !== 'move') this.back = this.side;
    if (side && side !== this.side) await this.show(side);
  }

  /** The sight over the square aimed at and the little chart, kept in step with the camera. */
  private seen = '';
  private sight() {
    const t = this.aim.target;
    if (!t || !this.c) { if (this.seen) { this.seen = ''; this.hud.reticle(null); this.hud.map(null); } return; }
    const p = this.scene.screen(t), size = this.scene.cellWidth(), key = [t.side, t.x, t.y, Math.round(p.x), Math.round(p.y), Math.round(size)].join();
    if (key === this.seen) return;
    this.seen = key;
    this.hud.reticle({ x: p.x, y: p.y, size, name: `${cellName(t.x, t.y)[0]} · ${t.y + 1}` });
    const v = this.scene.window(t.side);
    if (v.w > 0.95) { this.hud.map(null); return; }
    const c = this.c, pub = t.side === 'enemy' ? c.foeSide : c.side;
    this.hud.map((g, px) => {
      const u = px / N;
      for (const s of pub.shots) { g.fillStyle = s.result === 'miss' ? 'rgba(232,213,163,.45)' : '#e0603c'; g.fillRect(s.x * u + 1, s.y * u + 1, u - 2, u - 2); }
      if (t.side === 'own') { g.fillStyle = 'rgba(217,164,65,.7)'; for (const s of c.ships) if (!s.sunk) for (const [x, y] of shipCells(s)) g.fillRect(x * u + 1, y * u + 1, u - 2, u - 2); }
      g.strokeStyle = '#d9a441'; g.lineWidth = 3; g.strokeRect(v.x * px + 1.5, v.y * px + 1.5, v.w * px - 3, v.h * px - 3);
      g.fillStyle = '#fff3d2'; g.beginPath(); g.arc((t.x + 0.5) * u, (t.y + 0.5) * u, u * 0.55, 0, 7); g.fill();
    }, t.x > N / 2 ? 'left' : 'right');
  }
}
