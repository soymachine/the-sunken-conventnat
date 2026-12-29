// The port: the kind of battle, the rival, the captain's name, and away.
// Four layouts share one set of controls and one behaviour, chosen with ?menu=N (to compare them):
//   0  the band of three steps side by side (the default);
//   1  the band as an accordion: the name and the button always there, only the step at hand opened;
//   2  a column of orders down the left side, the steps unfolding one at a time between the name and the button;
//   3  the order as one sentence ("Captain [name] sets sail for a [Classic] battle against [the machine]").
//   4  the phone's (always there, never on the desk): the button and what it will do, the rest folded under it.
// Each of 1–3 shows a different button tied to the logo: a wave of its teal sea (1), its ribbon held by two
// tentacles (2), its anchor on the compass rose, weighed as you sail (3).
import './home.css';
import { setStats, statsOn } from '../net/stats';
import { Mode, TURN_SECONDS } from '../game/engine';
import { Lang, getLang, setLang, tr } from './i18n';
import { openHowTo } from './howto';
import { openShipViewer } from './shipViewer';
import { mountAccountBar } from './captain';
import { install, installWay, onInstallChange } from './app';
import { TableKind, chooseTable, coarse } from './table';

export interface LobbyHandlers {
  bot(name: string, mode: Mode): void;
  create(name: string, mode: Mode): void;
  join(name: string, code: string): void;
  /** Look for any captain at sea (the quick match). */
  quick(name: string, mode: Mode): void;
  /** Call off the search. */
  cancelQuick(): void;
  /** Give up the room just opened, before anyone has joined it. */
  closeRoom?(): void;
  /** The battle left half way: take it up again, or let it go. */
  resume?(): void;
  forget?(): void;
  /** The sound, for the port's settings: whether it is off, the channel volumes, and changing them. */
  sound?: { muted(): boolean; toggle(): boolean; vol(): Record<string, number>; setVol(k: 'music' | 'sfx' | 'ambience' | 'ui', v: number): void };
}

type Foe = 'bot' | 'quick' | 'create' | 'join';
type Step = 'mode' | 'foe';
const MODES: { id: Mode; name: string; pic: string; text: string }[] = [
  { id: 'classic', name: 'Classic', pic: 'broadside', text: `16×16 charts, a fleet of 5 ships and ${TURN_SECONDS.classic} s a turn` },
  { id: 'blitz', name: 'Blitz', pic: 'fire', text: `10×10 charts, a fleet of 4 ships and ${TURN_SECONDS.blitz} s a turn` },
];
const FOES: { id: Foe; name: string; pic: string; text: string }[] = [
  { id: 'bot', name: 'The machine', pic: 'turn', text: 'Sail now, alone' },
  { id: 'quick', name: 'Online match', pic: 'fireship', text: 'Any captain at sea' },
  { id: 'create', name: 'Create a room', pic: 'spy', text: 'Invite a friend' },
  { id: 'join', name: 'Join a room', pic: 'sail', text: "With a friend's code" },
];
const GO: Record<Foe, string> = { bot: 'Set sail', quick: 'Find a rival', create: 'Open the room', join: 'Join the battle' };
/** The words of the sentence (layout 3), written for each language rather than translated piece by piece. */
const ORDER: Record<Lang, { a: string; b: string; c: string; cJoin: string; d: string; mode: Record<Mode, string>; foe: Record<Foe, string> }> = {
  en: { a: 'Captain', b: 'sets sail for a', c: 'battle against', cJoin: 'joins', d: 'with the code', mode: { classic: 'Classic', blitz: 'Blitz', convoy: 'Convoy' }, foe: { bot: 'the machine', quick: 'any captain at sea', create: 'a friend (new room)', join: "a friend's room" } },
  es: { a: 'El capitán', b: 'zarpa a una batalla', c: 'contra', cJoin: 'se une a', d: 'con el código', mode: { classic: 'Clásica', blitz: 'Rápida', convoy: 'Convoy' }, foe: { bot: 'la máquina', quick: 'cualquier capitán', create: 'un amigo (sala nueva)', join: 'la sala de un amigo' } },
};

const choice = (kind: 'mode' | 'foe', c: { id: string; name: string; pic: string; text: string }) =>
  `<button type="button" class="choice" data-${kind}="${c.id}" role="radio"><span class="pic" style="background-image:url(/ui/cards/${c.pic}.webp)"></span><span class="txt"><b>${c.name}</b><small>${c.text}</small></span></button>`;
const modeChoices = (cls: string) => `<div class="choices ${cls}" role="radiogroup" aria-label="Kind of battle">${MODES.map((m) => choice('mode', m)).join('')}</div>`;
const foeChoices = (cls: string) => `<div class="choices ${cls}" role="radiogroup" aria-label="Your rival">${FOES.map((f) => choice('foe', f)).join('')}</div>`;
const NAME = '<input id="capName" maxlength="20" autocomplete="off" placeholder="Sign your name" aria-label="Captain\'s name" spellcheck="false">';
const CODE = '<input id="code" maxlength="4" placeholder="CODE" aria-label="Room code" autocomplete="off" spellcheck="false" hidden>';
const INVITE = `<div class="invite" hidden>
  <p class="num"><span>Your room</span></p>
  <div class="drums" aria-label="Room code"></div>
  <div class="inviteBtns"><button type="button" class="ghost" id="copyCode" data-keep="1">Copy code</button><button type="button" class="ghost" id="copyLink" data-keep="1">Copy invite link</button></div>
  <p class="link" id="inviteLink"></p>
</div>`;
// The quick match under way: the glass turning, how long, how many others are looking, and a way out.
const SEEK = `<div class="seek" hidden>
  <p class="num"><span>Online match</span></p>
  <p class="seekText">Scanning the horizon for a captain…</p>
  <p class="seekMeta"><b class="seekTime">0:00</b> · <span class="seekCount"></span></p>
  <div class="inviteBtns"><button type="button" class="ghost" id="seekCancel" data-keep="1">Call it off</button><button type="button" class="ghost" id="seekBot" data-keep="1" hidden>Play the machine instead</button></div>
</div>`;
const STATUS = '<p class="hStatus status" role="status"></p>';
/** A collapsible step (layouts 1 and 2): its tab carries the number, the question and the answer given. */
const acc = (step: Step, n: number, label: string, body: string) => `<section class="acc" data-step="${step}">
  <button type="button" class="tab" data-open="${step}" aria-expanded="false"><i>${n}</i><span class="lbl">${label}</span><b class="val" data-val="${step}"></b><em class="pen" aria-hidden="true">✎</em></button>
  <div class="body">${body}</div></section>`;

/* ---------- the three buttons ---------- */
// 1 · A gold plate the logo's teal sea rises through, and breaks over as you sail.
const GO_WAVE = '<button type="button" class="goBtn goWave" id="go"><span class="sea" aria-hidden="true"></span><span class="goTxt"></span></button>';
// 2 · The logo's teal ribbon, held at each end by a tentacle that tightens as you aim and lets go as you sail.
const TENTACLE = `<svg class="tent" viewBox="0 0 60 90" aria-hidden="true"><path d="M30 88 C22 70 12 58 14 40 C16 22 34 16 42 24 C49 31 44 42 36 40 C30 39 31 31 36 32" fill="none" stroke="#1d2f33" stroke-width="13" stroke-linecap="round"/>
  <path d="M30 88 C22 70 12 58 14 40 C16 22 34 16 42 24 C49 31 44 42 36 40 C30 39 31 31 36 32" fill="none" stroke="#3d5a5e" stroke-width="9" stroke-linecap="round"/>
  ${[[17, 66], [14, 52], [15, 39], [21, 28], [31, 22], [40, 26]].map(([x, y]) => `<circle cx="${x + 3}" cy="${y}" r="2.6" fill="#d9c79a" stroke="#6b5a3a" stroke-width=".8"/>`).join('')}</svg>`;
const GO_RIBBON = `<button type="button" class="goBtn goRibbon" id="go">${TENTACLE}<span class="band"><span class="goTxt"></span></span>${TENTACLE}</button>`;
// 3 · The logo's anchor on its compass rose, in a brass medal ringed with teal; the rose turns as you aim and the
// anchor is weighed as you sail. Under it, the order on the logo's ribbon.
const ROSE = `<svg class="rose" viewBox="-50 -50 100 100" aria-hidden="true">
  <circle r="47" fill="none" stroke="#7a5f24" stroke-width="1.2"/><circle r="41" fill="none" stroke="#7a5f24" stroke-width=".7" stroke-dasharray="2 3"/>
  ${[0, 90, 180, 270].map((a) => `<g transform="rotate(${a})"><polygon points="0,-44 7,-7 0,0" fill="#f3d98a"/><polygon points="0,-44 -7,-7 0,0" fill="#a77d2e"/></g>`).join('')}
  ${[45, 135, 225, 315].map((a) => `<g transform="rotate(${a})"><polygon points="0,-30 5,-5 0,0" fill="#d9b25c"/><polygon points="0,-30 -5,-5 0,0" fill="#7a5a22"/></g>`).join('')}</svg>`;
const ANCHOR = `<svg class="anchor" viewBox="-50 -50 100 100" aria-hidden="true">
  <defs><linearGradient id="anchorGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0b8"/><stop offset=".45" stop-color="#e5b94e"/><stop offset="1" stop-color="#8a6420"/></linearGradient></defs>
  ${['#3a2508', 'url(#anchorGold)'].map((c, i) => `<g fill="none" stroke="${c}" stroke-width="${i ? 6 : 10}" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="0" cy="-33" r="6.5"/><line x1="0" y1="-26" x2="0" y2="31"/><line x1="-15" y1="-15" x2="15" y2="-15"/><path d="M-27 9 Q-25 31 0 33 Q25 31 27 9"/></g>
    <path d="M-34 3 L-21 9 L-31 18 Z M34 3 L21 9 L31 18 Z" fill="${c}" stroke="${c}" stroke-width="${i ? 1 : 5}" stroke-linejoin="round"/>`).join('')}</svg>`;
const GO_ANCHOR = `<button type="button" class="goBtn goAnchor" id="go"><span class="medal" aria-hidden="true">${ROSE}${ANCHOR}</span><span class="band"><span class="goTxt"></span></span></button>`;

/** Words put together here, out of the translator's reach. */
const say = (t: string) => (getLang() === 'es' ? tr(t) : t);

export class Lobby {
  private root = document.getElementById('lobby')!;
  private q = <T extends Element>(s: string) => this.root.querySelector(s) as T;
  private variant: number;

  constructor(on: LobbyHandlers, online: boolean, phone = false) {
    const v = this.variant = phone ? 4 : Math.max(0, Math.min(3, Number(new URLSearchParams(location.search).get('menu')) || 0));
    const docks = [
      // 0 · The band: three steps side by side.
      `<div class="dock">
        <div class="steps">
          <section class="step" id="stepMode"><p class="num"><i>1</i><span>Kind of battle</span></p>${modeChoices('two')}<p class="note">In a friend's room, its captain has already chosen.</p></section>
          <section class="step" id="stepFoe"><p class="num"><i>2</i><span>Your rival</span></p>${foeChoices('four')}</section>
          <section class="step" id="stepGo"><p class="num"><i>3</i><span data-label="name">Captain's name</span></p><div class="fields">${CODE}${NAME}</div>
            <button type="button" class="sail" id="go"><span class="goTxt"></span></button>${INVITE}${SEEK}</section>
        </div>${STATUS}</div>`,
      // 1 · The accordion band.
      `<div class="dock m1"><div class="band">
        <div class="who"><p class="num"><span data-label="name">Captain's name</span></p><div class="fields">${CODE}${NAME}</div></div>
        ${acc('mode', 1, 'Kind of battle', `${modeChoices('two')}<p class="note">In a friend's room, its captain has already chosen.</p>`)}
        ${acc('foe', 2, 'Your rival', foeChoices('four'))}
        <div class="goBox">${GO_WAVE}</div>${INVITE}${SEEK}
      </div>${STATUS}</div>`,
      // 2 · The column of orders.
      `<div class="dock m2"><div class="col">
        <p class="num"><span data-label="name">Captain's name</span></p><div class="fields">${NAME}</div>
        ${acc('mode', 1, 'Kind of battle', `${modeChoices('list')}<p class="note">In a friend's room, its captain has already chosen.</p>`)}
        ${acc('foe', 2, 'Your rival', `${foeChoices('list')}<div class="codeBox">${CODE}</div>`)}
        ${INVITE}${SEEK}<div class="goBox">${GO_RIBBON}</div>${STATUS}
      </div></div>`,
      // 3 · The order in one sentence.
      `<div class="dock m3">
        <p class="orderLine" translate="no"><span data-w="a"></span> ${NAME} <span data-w="b"></span>
          <button type="button" class="chip" data-pop="mode" aria-haspopup="true"><b data-val3="mode"></b><i>▾</i></button>
          <span data-w="c"></span> <button type="button" class="chip" data-pop="foe" aria-haspopup="true"><b data-val3="foe"></b><i>▾</i></button>
          <span data-w="d"></span> ${CODE}</p>
        <div class="pop" data-for="mode" hidden>${modeChoices('two')}</div>
        <div class="pop" data-for="foe" hidden>${foeChoices('four')}</div>
        <div class="goRow">${GO_ANCHOR}</div>${INVITE}${SEEK}${STATUS}</div>`,
      // 4 · The phone: sail at once with the last choices; each folds open above the button when it is to be changed.
      `<div class="dock m4"><div class="card">
        <div class="resume" hidden><button type="button" class="plaque" id="resumeGo"><b>Resume the battle</b><small></small></button><button type="button" class="drop" id="resumeNo" aria-label="Leave that battle">×</button></div>
        ${acc('mode', 1, 'Kind of battle', `${modeChoices('list')}<p class="note">In a friend's room, its captain has already chosen.</p>`)}
        ${acc('foe', 2, 'Your rival', foeChoices('list'))}
        <div class="who"><span class="lbl">Captain's name</span>${NAME}</div>
        <div class="codeBox"><span class="lbl">Room code</span>${CODE}</div>
        ${INVITE}${SEEK}${STATUS}<div class="goBox">${GO_WAVE}</div>
      </div></div>`,
    ];
    this.root.classList.add('home', `v${v}`);
    this.root.innerHTML = `
      <div class="hero" aria-hidden="true"><div class="art"></div></div>
      <h1 class="logoBox"><img src="/ui/${phone ? 'phone/' : ''}home_logo.webp" alt="The Sunken Covenant — a naval strategy game" draggable="false"></h1>
      <div class="accountBar setBar"><button type="button" class="plate" id="homeSet" data-keep="1" aria-expanded="false" aria-controls="homeMenu"${phone ? ' aria-label="Settings">⚙\uFE0E' : '>Settings'}</button></div>
      <div class="homeMenu" id="homeMenu" hidden>
        <p class="opt">Language</p>
        <div class="seg" role="radiogroup" aria-label="Language" translate="no"><button type="button" data-keep="1" data-lang="en">English</button><button type="button" data-keep="1" data-lang="es">Español</button></div>
        <p class="opt">Sound</p>
        <div class="seg" role="radiogroup" aria-label="Sound"><button type="button" data-keep="1" data-snd="on">On</button><button type="button" data-keep="1" data-snd="off">Off</button></div>
        <div class="vols">${[['music', 'Music'], ['sfx', 'Effects'], ['ambience', 'Ambience'], ['ui', 'Interface']].map(([k, n]) => `<label><span>${n}</span><input type="range" min="0" max="1" step="0.05" data-vol="${k}" aria-label="${n}"></label>`).join('')}</div>
        <p class="opt" title="Whether battles are finished and players come back. No names, no identifiers.">Anonymous statistics</p>
        <div class="seg" role="radiogroup" aria-label="Anonymous statistics"><button type="button" data-keep="1" data-stats="on">On</button><button type="button" data-keep="1" data-stats="off">Off</button></div>
        ${phone || coarse() ? `<p class="opt">Table</p>
        <div class="seg" role="radiogroup" aria-label="Table"><button type="button" data-keep="1" data-table="mobile"${phone ? ' class="on"' : ''}>Touch</button><button type="button" data-keep="1" data-table="desk"${phone ? '' : ' class="on"'}>Computer</button></div>` : ''}
        ${phone ? `<div class="instBox" hidden><button type="button" class="ghost" id="installGo" data-keep="1">Install the game</button><p class="opt instHow">To install it: Share, then “Add to Home Screen”. If you have an account, sign in again there.</p></div>` : ''}
      </div>
      ${docks[v]}
      <footer class="hFoot">
        <button type="button" class="ghost" id="howLink">How to play</button>
        <button type="button" class="ghost" id="ships3d">3D Ships</button>
        <span class="version">Version ${__APP_VERSION__} · <a href="/privacy.html" target="_blank" rel="noopener">Privacy</a> · <a href="/terms.html" target="_blank" rel="noopener">Terms</a> · <a href="/credits.html" target="_blank" rel="noopener">Credits</a></span>
      </footer>`;

    // Settings: the language and the sound, in a panel that drops from the plate in the top right corner.
    const menu = this.q<HTMLElement>('#homeMenu'), setBtn = this.q<HTMLElement>('#homeSet');
    const paintSet = () => {
      this.root.querySelectorAll<HTMLElement>('[data-lang]').forEach((b) => b.classList.toggle('on', b.dataset.lang === getLang()));
      const muted = on.sound?.muted() ?? false;
      this.root.querySelectorAll<HTMLElement>('[data-snd]').forEach((b) => b.classList.toggle('on', (b.dataset.snd === 'off') === muted));
      this.root.querySelectorAll<HTMLElement>('[data-stats]').forEach((b) => b.classList.toggle('on', (b.dataset.stats === 'on') === statsOn()));
      const vol = on.sound?.vol() ?? {};
      this.root.querySelectorAll<HTMLInputElement>('[data-vol]').forEach((i) => { i.value = String(vol[i.dataset.vol!] ?? 1); i.disabled = muted; });
    };
    const openSet = (open: boolean) => { menu.hidden = !open; setBtn.setAttribute('aria-expanded', String(open)); if (open) paintSet(); };
    setBtn.onclick = (e) => { e.stopPropagation(); openSet(menu.hidden === true); };
    addEventListener('pointerdown', (e) => { if (!menu.hidden && !menu.contains(e.target as Node) && e.target !== setBtn) openSet(false); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) openSet(false); });
    this.root.querySelectorAll<HTMLElement>('[data-lang]').forEach((b) => (b.onclick = () => { setLang(b.dataset.lang as Lang); paintSet(); }));
    this.root.querySelectorAll<HTMLElement>('[data-snd]').forEach((b) => (b.onclick = () => { if ((b.dataset.snd === 'off') !== (on.sound?.muted() ?? false)) on.sound?.toggle(); paintSet(); }));
    this.root.querySelectorAll<HTMLElement>('[data-stats]').forEach((b) => (b.onclick = () => { setStats(b.dataset.stats === 'on'); paintSet(); }));
    this.root.querySelectorAll<HTMLInputElement>('[data-vol]').forEach((i) => (i.oninput = () => on.sound?.setVol(i.dataset.vol as 'music', +i.value)));
    this.root.querySelectorAll<HTMLElement>('[data-table]').forEach((b) => (b.onclick = () => { if (!b.classList.contains('on')) chooseTable(b.dataset.table as TableKind); }));
    paintSet();
    const inst = this.root.querySelector<HTMLElement>('.instBox');
    if (inst) {
      const offer = () => { const way = installWay(); inst.hidden = !way; this.q<HTMLElement>('#installGo').hidden = way !== 'button'; this.q<HTMLElement>('.instHow').hidden = way !== 'share'; };
      this.q<HTMLElement>('#installGo').onclick = () => void install();
      onInstallChange(offer); offer();
    }
    this.q<HTMLElement>('#howLink').onclick = () => openHowTo();
    this.q<HTMLElement>('#ships3d').onclick = () => void openShipViewer();

    const name = this.q<HTMLInputElement>('#capName'), codeIn = this.q<HTMLInputElement>('#code');
    try { name.value = localStorage.getItem('tsc:name') || ''; } catch { /* storage unavailable */ }
    // A signed-in captain's name fills the field (the corner bar also opens the Captain's Log).
    let filled = '';
    mountAccountBar(this.root, (n) => { if (!name.value.trim() || name.value === filled || name.value === localStorage.getItem('tsc:name')) { name.value = n; filled = n; } });
    const who = () => { const n = name.value.trim() || 'Captain'; try { localStorage.setItem('tsc:name', n); } catch { /* ignore */ } return n; };

    // The choices are remembered between visits; a first visit opens the first step, a returning one finds them made.
    const kept = (k: string, d: string) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
    const keep = (k: string, val: string) => { try { localStorage.setItem(k, val); } catch { /* storage unavailable */ } };
    const returning = kept('tsc:mode', '') !== '';
    // On the phone a first battle is a Blitz: larger squares and shorter turns.
    let mode = (kept('tsc:mode', phone ? 'blitz' : 'classic') === 'blitz' ? 'blitz' : 'classic') as Mode;
    let foe = kept('tsc:foe', 'bot') as Foe;
    if (!online || !['bot', 'quick', 'create', 'join'].includes(foe)) foe = 'bot';
    let open: Step | null = returning || phone ? null : 'mode';
    let pop: Step | null = null;

    const paint = () => {
      this.root.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => { const sel = b.dataset.mode === mode; b.classList.toggle('on', sel); b.setAttribute('aria-checked', String(sel)); });
      this.root.querySelectorAll<HTMLElement>('[data-foe]').forEach((b) => { const sel = b.dataset.foe === foe; b.classList.toggle('on', sel); b.setAttribute('aria-checked', String(sel)); });
      const join = foe === 'join';
      this.root.classList.toggle('joining', join);
      codeIn.hidden = !join;
      this.root.querySelectorAll('[data-label=name]').forEach((e) => (e.textContent = join && v < 2 ? 'Room code and name' : "Captain's name"));
      this.q('#go .goTxt').textContent = GO[foe];
      // The steps' tabs (1, 2): which is open, and the answers given.
      this.root.querySelectorAll<HTMLElement>('.acc').forEach((s) => {
        const o = s.dataset.step === open;
        s.classList.toggle('open', o);
        s.querySelector('.tab')!.setAttribute('aria-expanded', String(o));
      });
      this.root.querySelectorAll<HTMLElement>('[data-val=mode]').forEach((e) => (e.textContent = join ? 'Set by the room' : MODES.find((m) => m.id === mode)!.name));
      this.root.querySelectorAll<HTMLElement>('[data-val=foe]').forEach((e) => (e.textContent = FOES.find((f) => f.id === foe)!.name));
      // The sentence (3), in the player's own language.
      if (v === 3) {
        const w = ORDER[getLang()];
        this.q('[data-w=a]').textContent = w.a;
        this.q('[data-w=b]').textContent = join ? '' : w.b;
        this.q<HTMLElement>('[data-pop=mode]').hidden = join;
        this.q('[data-w=c]').textContent = join ? w.cJoin : w.c;
        this.q('[data-w=d]').textContent = join ? w.d : '';
        this.q('[data-val3=mode]').textContent = w.mode[mode];
        this.q('[data-val3=foe]').textContent = w.foe[foe];
        this.root.querySelectorAll<HTMLElement>('.pop').forEach((p) => { p.hidden = p.dataset.for !== pop; });
        this.root.querySelectorAll<HTMLElement>('.chip').forEach((c) => c.classList.toggle('on', c.dataset.pop === pop));
      }
    };
    addEventListener('tsc:lang', paint);
    // Picking an answer moves on to the next step that wants one (or closes the steps, leaving the name and the button).
    const next = (after: Step) => {
      if (v === 3) { pop = null; return; }
      if (v === 0) return;
      if (v === 4) { open = null; return; }
      open = after === 'mode' ? 'foe' : null;
      if (!open) (foe === 'join' ? codeIn : name).focus({ preventScroll: true });
    };
    this.root.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => (b.onclick = () => { mode = b.dataset.mode as Mode; keep('tsc:mode', mode); next('mode'); paint(); }));
    this.root.querySelectorAll<HTMLElement>('[data-foe]').forEach((b) => (b.onclick = () => {
      foe = b.dataset.foe as Foe; keep('tsc:foe', foe); next('foe'); paint();
      if (foe === 'join') codeIn.focus({ preventScroll: true });
      if (v === 4 && foe === 'create') this.status('');
    }));
    this.root.querySelectorAll<HTMLElement>('[data-open]').forEach((t) => (t.onclick = () => {
      const s = t.dataset.open as Step;
      if (s === 'mode' && foe === 'join') return;
      open = open === s ? null : s; paint();
    }));
    this.root.querySelectorAll<HTMLElement>('[data-pop]').forEach((c) => (c.onclick = (e) => { e.stopPropagation(); const s = c.dataset.pop as Step; pop = pop === s ? null : s; paint(); }));
    addEventListener('pointerdown', (e) => { if (pop && !(e.target as Element).closest('.pop, .chip')) { pop = null; paint(); } });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && pop) { pop = null; paint(); } });
    paint();

    // Away: each button plays its little piece (the wave breaks, the tentacles let go, the anchor is weighed) first.
    const goBtn = this.q<HTMLButtonElement>('#go');
    const launch = (act: () => void) => {
      if (v === 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) { act(); return; }
      goBtn.classList.add('going');
      setTimeout(() => { goBtn.classList.remove('going'); act(); }, v === 3 ? 650 : 450);
    };
    const go = () => {
      if (foe === 'join') {
        const c = codeIn.value.trim().toUpperCase();
        if (c.length !== 4) { this.status('A room code has four characters.', true); codeIn.focus(); return; }
        launch(() => on.join(who(), c));
      } else launch(() => (foe === 'bot' ? on.bot(who(), mode) : foe === 'quick' ? on.quick(who(), mode) : on.create(who(), mode)));
    };
    goBtn.onclick = go;
    name.onkeydown = (e) => { if (e.key === 'Enter') go(); };
    codeIn.onkeydown = (e) => { if (e.key === 'Enter') go(); };
    this.pickFoe = (f) => { foe = f; open = null; paint(); };
    if (phone) {
      // The version and the legal links go into Settings: the foot keeps what a thumb needs.
      menu.append(this.q('.hFoot .version'));
      this.q<HTMLElement>('#resumeGo').onclick = () => on.resume?.();
      this.q<HTMLElement>('#resumeNo').onclick = () => on.forget?.();
      // The phone's own share sheet first (a friend is a message away); copying stays for browsers without one.
      const btns = this.q<HTMLElement>('.invite .inviteBtns');
      btns.insertAdjacentHTML('beforebegin', '<button type="button" class="share" id="shareRoom" data-keep="1">Send the invitation</button>');
      btns.insertAdjacentHTML('afterend', '<button type="button" class="ghost" id="closeRoom" data-keep="1">Close the room</button>');
      this.q<HTMLElement>('#shareRoom').hidden = !navigator.share;
      this.q<HTMLElement>('#shareRoom').onclick = () => void navigator.share({ title: 'The Sunken Covenant', text: say('Join me in a naval battle!'), url: this.link }).catch(() => { /* closed without choosing */ });
      this.q<HTMLElement>('#closeRoom').onclick = () => on.closeRoom?.();
    }
    this.q<HTMLElement>('#seekCancel').onclick = () => on.cancelQuick();
    this.q<HTMLElement>('#seekBot').onclick = () => { on.cancelQuick(); on.bot(who(), mode); };
    if (!online) {
      this.root.querySelectorAll<HTMLButtonElement>('[data-foe=quick], [data-foe=create], [data-foe=join]').forEach((b) => { b.disabled = true; b.dataset.off = '1'; });
      codeIn.disabled = true;
      this.status('Online rooms need a Firebase project — see docs/FIREBASE_SETUP.md.');
    }
  }

  show(v: boolean) { this.root.hidden = !v; if (v) { this.invite(false); this.seek(null); this.busy(false); } }
  private link = '';
  /** The phone's port offers the battle that was left half way. */
  resume(b: { foe: string; mode: Mode } | null) {
    const r = this.root.querySelector<HTMLElement>('.resume');
    if (!r) return;
    r.hidden = !b;
    this.root.classList.toggle('resuming', !!b);
    if (b) r.querySelector('small')!.textContent = `${say(MODES.find((m) => m.id === b.mode)?.name ?? 'Convoy')} · ${say(b.foe)}`;
  }
  private pickFoe: (f: Foe) => void = () => {};
  /** The room is open: its code takes the place of the steps, the name and the button. */
  private invite(on: boolean) {
    this.q<HTMLElement>('.invite').hidden = !on;
    this.root.classList.toggle('inviting', on);
  }
  /**
   * The quick match: `null` closes the panel; otherwise the seconds spent looking and how many other captains are
   * waiting. After a while the machine is offered, so no one waits for ever.
   */
  seek(s: { secs: number; others: number } | null) {
    const panel = this.q<HTMLElement>('.seek');
    panel.hidden = !s;
    this.root.classList.toggle('inviting', !!s);
    if (!s) return;
    const t = Math.floor(s.secs);
    this.q('.seekTime').textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    this.q('.seekCount').textContent = s.others === 0 ? 'no other captain is waiting' : s.others === 1 ? 'one other captain is waiting' : `${s.others} other captains are waiting`;
    this.q('.seekText').textContent = s.secs < 60 ? 'Scanning the horizon for a captain…' : 'The sea is quiet. Keep watching, or sail against the machine meanwhile.';
    this.q<HTMLElement>('#seekBot').hidden = s.secs < 60;
  }
  busy(b: boolean) { this.root.querySelectorAll<HTMLButtonElement>('button').forEach((x) => { if (!x.dataset.off && !x.dataset.keep) x.disabled = b; }); }
  status(text: string, err = false) { const s = this.q<HTMLElement>('.status'); s.textContent = text; s.classList.toggle('err', err); }
  /** The room is open: show its code, with ways to pass it on. */
  showCode(code: string) {
    this.q<HTMLElement>('.drums').innerHTML = [...code].map((c) => `<span>${c}</span>`).join('');
    const link = this.link = `${location.origin}/?join=${code}`;
    this.q<HTMLElement>('#inviteLink').textContent = link;
    const copy = (id: string, text: string, done: string) => {
      const b = this.q<HTMLButtonElement>(id), label = b.textContent;
      b.onclick = () => navigator.clipboard.writeText(text).then(
        () => { b.textContent = done; setTimeout(() => (b.textContent = label), 1600); },
        () => { const r = document.createRange(); r.selectNodeContents(this.q('#inviteLink')); getSelection()?.removeAllRanges(); getSelection()?.addRange(r); },
      );
    };
    copy('#copyCode', code, 'Copied');
    copy('#copyLink', link, 'Link copied');
    this.invite(true);
    this.status('Send the code or the link to your rival. The battle begins as soon as they join…');
  }

  /** Opened from an invite link: the code is filled in, the guest only signs and joins. */
  invited(code: string) {
    this.q<HTMLInputElement>('#code').value = code;
    this.pickFoe('join');
    this.status(`You are invited to room ${code}. Sign your name and press Join.`);
    if (this.variant !== 4) this.q<HTMLInputElement>('#capName').focus();
  }
}
