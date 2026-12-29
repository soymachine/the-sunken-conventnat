// The phone's table. It keeps every piece the desk fills in (the cards, the purse, the fleets, the log: a new card
// works on both without touching this file) and lays them out for a thumb: a bar with the turn, a strip with the
// fleet and the sky, one chart, and under it the hand, which gives way to the shot being aimed or the ship at the helm.
import './mobile.css';
import { ITEMS, ITEM_HELP, Item } from '../../game/powerups';
import { CMDS, Client, Cmd } from '../../game/engine';
import { CMD_INFO } from '../commanders';
import type { Insets } from '../../render/scene';
import { HelmState, Hud, HudHandlers, Mode, cardWords, dossier, markMentions } from '../hud';
import { getLang } from '../i18n';
import type { Table } from '../table';

type Side = 'own' | 'enemy';
/** What the bottom of the table shows while a card is open or a square is aimed at. */
export interface Panel {
  tool: Mode; name: string; ap: string; text: string; warn: string;
  /** The way the card will lie, on its turn button ('' for cards with none). */
  turn: string;
  /** The word on the big button, null for no button at all; `ok` when it can be pressed. */
  go: string | null; ok: boolean;
}
/** What the table asks of the touch controller (play.ts). */
export interface TouchHandlers { card(tool: Mode): void; confirm(): void; cancel(): void; look(side: Side): void }
type Sheet = 'mine' | 'foe' | 'shop' | 'menu' | 'info';

export const L = (en: string, es: string) => (getLang() === 'es' ? es : en);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export class MobileHud extends Hud implements Table {
  private touch!: TouchHandlers;
  private side: Side = 'own';
  private sheet: Sheet | null = null;
  private helmOn: { pick(id: string): void; hover(id: string | null): void } | undefined;
  private helmDrawn = '';

  constructor(on: HudHandlers) {
    super(on);
    document.documentElement.classList.add('mob');
    // The notch and the home bar are ours to lay the table around.
    document.querySelector('meta[name=viewport]')?.setAttribute('content', 'width=device-width, initial-scale=1, viewport-fit=cover');
    const r = this.root, q = this.q;
    r.insertAdjacentHTML('beforeend', `
      <header class="mTop"><button type="button" class="mMenuBtn" aria-label="Menu" aria-haspopup="true">≡</button></header>
      <div class="mStrip">
        <button type="button" class="mFleet" aria-label="Enemy fleet"></button><button type="button" class="mFleet mOther" aria-label="Enemy fleet"></button>
        <button type="button" class="mChip" id="mWind" aria-label="Wind"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12 L17 12 M12 6 L18.5 12 L12 18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg><b></b></button>
        <button type="button" class="mChip" id="mMael" aria-label="Maelstrom"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12 a1.6 1.6 0 0 1 3 1 a4 4 0 0 1 -7 0 a6 6 0 0 1 10 -5 a8 8 0 0 1 -1 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><b></b></button>
        <button type="button" class="mChip" id="mPurse" aria-label="Quartermaster"></button>
      </div>
      <div class="mStage" aria-hidden="true"></div>
      <div class="mReticle" hidden aria-hidden="true"><b></b></div>
      <canvas class="mMap" width="144" height="144" hidden aria-hidden="true"></canvas>
      <div class="mBottom">
        <nav class="mTabs" role="tablist"><button type="button" role="tab" data-side="enemy"><i>⚔</i> <span>Enemy waters</span></button><button type="button" role="tab" data-side="own"><i>⚓</i> <span>My fleet</span></button></nav>
        <div class="mSay"></div>
        <div class="mHand"></div>
        <section class="mPanel" hidden></section>
        <section class="mHelm" hidden></section>
      </div>
      <div class="mShade" hidden></div>
      <div class="mSheet mMenu card" hidden><h2>Menu</h2></div>
      <div class="mSheet mInfo card" hidden></div>`);
    const put = (into: string, ...what: string[]) => what.forEach((w) => q(into).append(q(w)));
    // The bar: my commander, whose turn it is with the clock under it, the action points, the menu.
    q('.mTop').prepend(q('.capMedal.mine'), q('.turnRow'), q('#turnClock'), q('#apSeals'));
    put('.mSay', '#turnWx', '#placeHint', '#hint', '#undoBtn');
    put('.mHand', '#belt', '#endTurn');
    put('.mBottom', '.placing');
    put('#mPurse', '#gold');
    put('.mStrip', '#toast');
    // Before the battle: a fresh formation at a touch.
    q('#spinShip').insertAdjacentHTML('afterend', '<button type="button" class="plaque" id="mRandom"></button>');
    q<HTMLElement>('#mRandom').onclick = () => { on.sound?.('click'); on.shuffle(); };
    // After it: the report can be folded away to look at both charts, now that neither fleet is hidden.
    q('.over .overBtns').insertAdjacentHTML('beforeend', '<button type="button" class="plaque dark" id="mCharts"></button>');
    q('.mBottom').insertAdjacentHTML('beforeend', '<div class="mReport"><button type="button" class="plaque"></button></div>');
    q<HTMLElement>('#mCharts').onclick = () => { r.classList.add('m-peek'); this.touch.look('enemy'); };
    q<HTMLElement>('.mReport button').onclick = () => r.classList.remove('m-peek');
    // The menu takes the buttons of the beam, written in full.
    const menu = q<HTMLElement>('.mMenu');
    menu.append(q('#logBtn'), q('#noteBtn'), q('#howBtn'), q('#menuBtn'), q('#quitBtn'));
    q('#howBtn').textContent = 'How to play';
    q('.card.left').insertAdjacentElement('afterbegin', q('#objective'));
    for (const s of ['.card.left', '.card.right', '#shopPop', '.mMenu', '.mInfo', '#menu', '#logPanel']) q(s).insertAdjacentHTML('afterbegin', '<button type="button" class="mClose" aria-label="Close">×</button>');

    // The sheets that rise from the bottom; the shade behind them puts them away.
    const toggle = (s: Sheet) => this.open(this.sheet === s ? null : s);
    q<HTMLElement>('.capMedal.mine').onclick = () => toggle('mine');
    r.querySelectorAll<HTMLElement>('.mFleet').forEach((b) => { b.onclick = () => toggle(b.dataset.side === 'own' ? 'mine' : 'foe'); });
    q<HTMLElement>('.mMenuBtn').onclick = () => toggle('menu');
    q<HTMLElement>('#mPurse').onclick = () => toggle('shop');
    q<HTMLElement>('#mWind').onclick = () => this.info('The wind', this.windHelp);
    q<HTMLElement>('#mMael').onclick = () => this.info('The maelstrom', this.maelHelp);
    q<HTMLElement>('.mShade').onclick = () => this.open(null);
    r.addEventListener('click', (e) => { if ((e.target as Element).closest('.mClose')) { this.open(null); this.toggleLog(false); q<HTMLElement>('#menu').hidden = true; q('#menuBtn').setAttribute('aria-expanded', 'false'); } });
    // The menu makes way for whatever was chosen from it (heard on the way down: some of its buttons keep the click).
    menu.addEventListener('click', (e) => { if ((e.target as Element).closest('button')) this.open(null); }, true);
    q<HTMLElement>('#shop').onclick = (e) => {
      const b = (e.target as Element).closest<HTMLElement>('button');
      if (!b || b.classList.contains('off')) return;
      this.open(null); on.buy(b.dataset.item as Item);
    };
    // Taking up a card opens it; the desk's tips that follow a mouse stay quiet.
    q<HTMLElement>('#belt').onclick = (e) => { const b = (e.target as Element).closest<HTMLElement>('button'); if (b) { on.sound?.('click'); this.touch.card(b.dataset.tool as Mode); } };
    const hush = (e: Event) => e.stopPropagation();
    for (const [el, ev] of [['.mHand', 'pointerover'], ['#shopPop', 'pointerover'], ['.card.left', 'pointerover'], ['.card.right', 'pointerover'], ['.card.left', 'pointerenter'], ['.card.right', 'pointerenter'], ['#shopPop', 'pointerleave']]) q(el).addEventListener(ev, hush, true);
    q('.mTabs').addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('button'); if (b) { on.sound?.('click'); this.touch.look(b.dataset.side as Side); } });
    q('.mPanel').addEventListener('click', (e) => {
      const act = (e.target as Element).closest<HTMLElement>('button')?.dataset.do;
      if (act === 'go') this.touch.confirm(); else if (act === 'back') this.touch.cancel(); else if (act === 'turn') on.turnAim();
    });
    const helm = q<HTMLElement>('.mHelm');
    helm.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement>('button');
      if (!b) return;
      if (b.dataset.do === 'back') this.touch.cancel(); else if (b.dataset.do === 'undo') q<HTMLElement>('#undoBtn').click();
      else if (b.getAttribute('aria-disabled') === 'true') { on.sound?.('denied'); this.log(b.title, 'bad'); } else if (b.dataset.helm) { this.helmOn?.hover(null); this.helmOn?.pick(b.dataset.helm); }
    });
    // While the thumb is on an order the chart shows what it would do; sliding off it lets it go.
    helm.addEventListener('pointerdown', (e) => { const b = (e.target as Element).closest<HTMLElement>('button[data-helm]'); if (b) this.helmOn?.hover(b.dataset.helm!); });
    for (const ev of ['pointerup', 'pointercancel']) helm.addEventListener(ev, () => setTimeout(() => this.helmOn?.hover(null), 0));
  }

  /** Who answers the taps: set once by main.ts. */
  attach(t: TouchHandlers) { this.touch = t; }

  /** The part of the page left free for the chart. */
  free = (): Insets => {
    const b = this.q('.mStage').getBoundingClientRect();
    return b.height > 60 ? { left: b.left + 4, right: innerWidth - b.right + 4, top: b.top + 3, bottom: innerHeight - b.bottom + 3 } : { left: 6, right: 6, top: 104, bottom: 200 };
  };
  onStage(f: () => void) { new ResizeObserver(f).observe(this.q('.mStage')); }

  private open(s: Sheet | null) {
    if (s && s !== this.sheet) this.on.sound?.('paper');
    this.sheet = s;
    if (s) this.root.dataset.sheet = s; else delete this.root.dataset.sheet;
    this.q<HTMLElement>('.mShade').hidden = !s;
    this.q<HTMLElement>('#shopPop').hidden = s !== 'shop';
    this.q<HTMLElement>('.mMenu').hidden = s !== 'menu';
    this.q<HTMLElement>('.mInfo').hidden = s !== 'info';
    this.q<HTMLElement>('#shopTip').hidden = true;
  }
  private info(title: string, text: string) {
    const box = this.q('.mInfo');
    box.querySelectorAll('h2, p').forEach((e) => e.remove());
    box.insertAdjacentHTML('beforeend', `<h2>${esc(title)}</h2><p>${esc(text)}</p>`);
    this.open('info');
  }

  /** Which chart is in view: its tab lights, and the strip counts its fleet. */
  tab(side: Side) {
    this.side = side;
    this.q('.mTabs').querySelectorAll<HTMLElement>('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.side === side)));
    this.strip();
  }
  private strip() {
    // The chart in view first; a tablet lying down has room for both fleets.
    const [here, other] = this.root.querySelectorAll<HTMLElement>('.mFleet');
    this.fleet(here, this.side); this.fleet(other, this.side === 'own' ? 'enemy' : 'own');
  }
  private fleet(b: HTMLElement, side: Side) {
    const own = side === 'own';
    b.dataset.side = side;
    const ships = [...this.root.querySelectorAll<HTMLElement>(own ? '#fleet li' : '#foeFleet li')];
    b.innerHTML = `<small>${own ? 'Your fleet' : 'Enemy fleet'}</small><span>${ships.map((li) => `<u class="${li.className}">${li.querySelector('.pips')?.innerHTML ?? ''}</u>`).join('')}</span>`;
    b.setAttribute('aria-label', own ? 'Your fleet' : 'Enemy fleet');
  }

  /** What a card says of itself, as the hand tells it. */
  card(tool: Mode) {
    const d = this.root.querySelector<HTMLElement>(`#belt .ocard[data-tool="${tool}"]`)?.dataset;
    return d ? { name: d.name!, ap: d.ap!, help: d.help!, why: d.why || '' } : null;
  }

  /** The open card or the shot being aimed; null brings the hand back. */
  panel(p: Panel | null) {
    const box = this.q<HTMLElement>('.mPanel');
    this.root.classList.toggle('m-panel', !!p);
    box.hidden = !p;
    if (!p) { box.innerHTML = ''; return; }
    const art = this.root.querySelector<HTMLElement>(`#belt .ocard[data-tool="${p.tool}"] .art`)?.getAttribute('style') ?? '';
    const html = `<div class="mCard"><span class="art" style="${art.replace(/"/g, "'")}"></span><div><h2><span>${esc(p.name)}</span><i class="cost">${esc(p.ap)}</i></h2><p>${esc(p.text)}</p>${p.warn ? `<p class="why">${esc(p.warn)}</p>` : ''}</div></div>
      <div class="mBtns"><button type="button" class="plaque dark" data-do="back">${L('Cancel', 'Cancelar')}</button>${p.turn ? `<button type="button" class="plaque dark mTurn" data-do="turn" aria-label="${L('Turn', 'Girar')}">${p.turn}</button>` : ''}${p.go !== null ? `<button type="button" class="plaque mGo" data-do="go"${p.ok ? '' : ' disabled'}>${esc(p.go)}</button>` : ''}</div>`;
    if (box.innerHTML !== html) box.innerHTML = html;
  }

  /** The gun sight over the square aimed at, with its name; null takes it away. */
  reticle(at: { x: number; y: number; size: number; name: string } | null) {
    const e = this.q<HTMLElement>('.mReticle');
    e.hidden = !at;
    if (!at) return;
    e.style.transform = `translate(${at.x}px, ${at.y}px)`;
    e.style.setProperty('--c', `${at.size}px`);
    // The name hangs under the sight when there is no room above it.
    e.classList.toggle('below', at.y - at.size < this.q('.mStage').getBoundingClientRect().top + 34);
    const b = e.querySelector('b')!; if (b.textContent !== at.name) b.textContent = at.name;
  }
  /** The little chart in the corner while the big one is drawn near; null hides it. */
  map(draw: ((g: CanvasRenderingContext2D, size: number) => void) | null, corner: 'left' | 'right' = 'right') {
    const m = this.q<HTMLCanvasElement>('.mMap');
    m.hidden = !draw;
    m.classList.toggle('atLeft', corner === 'left');
    const g = draw && m.getContext('2d');
    if (g) { g.clearRect(0, 0, m.width, m.height); draw(g, m.width); }
  }

  /**
   * Choosing a commander: one sheet a screen, passed by swiping or by the faces along the top. The one in view is
   * the one taken; the cards a sheet names explain themselves at a touch.
   */
  override chooseCommander(current: Cmd | null): Promise<Cmd> {
    let pick = current;
    try { const v = localStorage.getItem('tsc:cmd') as Cmd; if (!pick && CMDS.includes(v)) pick = v; } catch { /* ignore */ }
    let at = Math.max(0, CMDS.indexOf(pick ?? CMDS[0]));
    const box = this.root.appendChild(document.createElement('div'));
    box.className = 'cmdModal mCmd';
    box.innerHTML = `<div class="card" role="dialog" aria-labelledby="cmdHead">
      <h2 id="cmdHead">Choose your commander</h2>
      <div class="cmds" role="radiogroup" aria-labelledby="cmdHead">${CMDS.map((k) => `<button type="button" class="cmd" data-cmd="${k}" role="radio" aria-label="${CMD_INFO[k].name}"><i class="face" style="background-image:url(/ui/cmd/${k}_face.webp)"></i></button>`).join('')}</div>
      <div class="mPages">${CMDS.map((k) => `<div class="dossier" data-page="${k}">${dossier(k)}</div>`).join('')}</div>
      <div class="mTip" hidden></div>
      <div class="mTake"><button class="plaque" type="button" data-act="ok">Take command</button></div>
    </div>`;
    const pages = box.querySelector<HTMLElement>('.mPages')!, tip = box.querySelector<HTMLElement>('.mTip')!;
    const paint = () => box.querySelectorAll<HTMLElement>('.cmd').forEach((b, i) => { b.classList.toggle('on', i === at); b.setAttribute('aria-checked', String(i === at)); });
    paint();
    pages.scrollLeft = at * pages.clientWidth;
    requestAnimationFrame(() => pages.querySelectorAll('.sheet').forEach(markMentions));
    // While a face's sheet glides in, the ones it passes are not chosen.
    let going = false, still = 0;
    pages.addEventListener('scroll', () => {
      tip.hidden = true;
      clearTimeout(still); still = window.setTimeout(() => { going = false; read(); }, 120);
      if (!going) read();
    });
    const read = () => { const i = Math.max(0, Math.min(CMDS.length - 1, Math.round(pages.scrollLeft / Math.max(1, pages.clientWidth)))); if (i !== at) { at = i; paint(); } };
    // The phone turned on its side: the same sheet stays in view.
    const turned = () => { pages.scrollLeft = at * pages.clientWidth; };
    addEventListener('resize', turned);
    box.addEventListener('click', (e) => {
      const t = e.target as Element, face = t.closest<HTMLElement>('.cmd'), card = t.closest<HTMLElement>('[data-card]');
      tip.hidden = !card;
      if (card) tip.innerHTML = cardWords(card.dataset.card!);
      if (face) { this.on.sound?.('click'); at = CMDS.indexOf(face.dataset.cmd as Cmd); going = true; paint(); pages.children[at].scrollTop = 0; pages.scrollTo({ left: at * pages.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
    });
    return new Promise((done) => {
      box.querySelector<HTMLElement>('[data-act=ok]')!.onclick = () => {
        try { localStorage.setItem('tsc:cmd', CMDS[at]); } catch { /* ignore */ }
        removeEventListener('resize', turned); clearTimeout(still);
        box.remove(); done(CMDS[at]);
      };
    });
  }

  override update(c: Client, mode: Mode, note = '') {
    const belt = this.q<HTMLElement>('#belt'), at = belt.scrollLeft;
    super.update(c, mode, note);
    belt.scrollLeft = at;
    if (c.pub.phase === 'over') { if (this.sheet) this.open(null); } else this.root.classList.remove('m-peek');
    this.q('#mRandom').textContent = L('At random', 'Al azar');
    this.q('#mCharts').textContent = L('See the charts', 'Ver los tableros');
    this.q('.mReport button').textContent = L('Back to the report', 'Volver al parte');
    const p = c.pub, calm = this.windTo === null;
    if (p.phase === 'placement' && !c.side.ready) this.q('#placeHint').textContent = 'Drag a ship to where you want her, or touch her and then a square.';
    const wind = this.q<HTMLElement>('#mWind');
    wind.hidden = p.phase !== 'battle';
    wind.classList.toggle('calm', calm);
    wind.querySelector('svg')!.style.transform = `rotate(${(this.windTo ?? 90) - 90}deg)`;
    wind.querySelector('b')!.textContent = calm ? L('calm', 'calma') : ['east', 'south', 'west', 'north'][p.wind ?? 0];
    const mael = this.q<HTMLElement>('#mael'), chip = this.q<HTMLElement>('#mMael');
    chip.hidden = mael.hidden; chip.classList.toggle('soon', mael.classList.contains('soon'));
    chip.querySelector('b')!.textContent = mael.querySelector('b')!.textContent;
    this.q<HTMLElement>('#mPurse').hidden = p.phase !== 'battle';
    // The quartermaster's goods explain themselves in the list: there is no mouse to hold over them.
    this.root.querySelectorAll<HTMLElement>('#shop button').forEach((b) => {
      const id = b.dataset.item as Item;
      b.insertAdjacentHTML('beforeend', `<p>${esc(ITEM_HELP[id] ?? ITEMS[id].blurb)}</p>${b.dataset.why ? `<p class="why">${esc(b.dataset.why)}</p>` : ''}`);
    });
    // And so do the ships in each fleet's sheet.
    this.root.querySelectorAll<HTMLElement>('#fleet li, #foeFleet li').forEach((li) => li.insertAdjacentHTML('beforeend', `<div><b>${esc(li.dataset.cls!)}</b> <em>${esc(li.dataset.state!)}</em><p>${esc(li.dataset.trait!)}</p></div>`));
    this.strip();
  }

  override helmBar(st: HelmState | null, on?: { pick(id: string): void; hover(id: string | null): void }) {
    const box = this.q<HTMLElement>('.mHelm');
    this.helmOn = on;
    this.root.classList.toggle('m-helm', !!st);
    box.hidden = !st;
    if (!st) { box.innerHTML = this.helmDrawn = ''; return; }
    // Redrawn only when an order changes: the thumb may be on a button while the chart shows its preview.
    const key = st.name + JSON.stringify(st.opts) + getLang();
    if (key === this.helmDrawn) return;
    this.helmDrawn = key;
    box.innerHTML = `<div class="mWho"><b>${esc(st.name)}</b></div><div class="mPad">${st.opts.map((o) => `<button type="button" data-helm="${o.id}" aria-disabled="${!o.ok}" title="${esc(o.ok ? o.tip : o.why)}"><b>${o.icon}</b><span>${esc(o.label)}</span><i class="cost">${o.ap}</i></button>`).join('')}</div>
      <div class="mSide"><button type="button" class="plaque dark" data-do="back">${L('Done', 'Hecho')}</button><button type="button" class="plaque" data-do="undo">↶ ${L('Undo', 'Deshacer')}</button></div>`;
  }
  override undoButton(show: boolean, undo?: () => void) {
    super.undoButton(show, undo);
    this.root.classList.toggle('m-undo', show);
  }

  override setHint(text: string) {
    super.setHint(text);
    this.q('#hint').classList.toggle('urgent', text.startsWith('No action points'));
  }
  // What only makes sense beside a mouse, or on a desk with two charts.
  override aim() {}
  override shipTip() {}
  override shipMenu() {}
  override standAside() {}
  /** The hand is folded away while a card is played: there is nothing to fly. */
  override snapCard() { return null; }
  protected override fitHand() { this.root?.querySelector<HTMLElement>('#belt')?.style.removeProperty('--belt-s'); }
  protected override placeLetter() {}
  override clearLog() { super.clearLog(); this.open(null); this.panel(null); this.reticle(null); this.map(null); }
}
