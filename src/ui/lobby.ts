// The port: the kind of battle, the rival, the captain's name, and away.
import './home.css';
import { Mode, TURN_SECONDS } from '../game/engine';
import { Lang, getLang, setLang } from './i18n';
import { openHowTo } from './howto';
import { openShipViewer } from './shipViewer';
import { mountAccountBar } from './captain';

export interface LobbyHandlers {
  bot(name: string, mode: Mode): void;
  create(name: string, mode: Mode): void;
  join(name: string, code: string): void;
  /** The sound, for the port's settings: whether it is off, the channel volumes, and changing them. */
  sound?: { muted(): boolean; toggle(): boolean; vol(): Record<string, number>; setVol(k: 'music' | 'sfx' | 'ambience' | 'ui', v: number): void };
}

export class Lobby {
  private root = document.getElementById('lobby')!;
  private q = <T extends Element>(s: string) => this.root.querySelector(s) as T;

  constructor(on: LobbyHandlers, online: boolean) {
    // The port: the key art fills the screen; under it, three steps in one band — the kind of battle, the rival,
    // and the captain's name with the button that sets sail.
    this.root.classList.add('home');
    this.root.innerHTML = `
      <div class="hero" aria-hidden="true"><div class="art"></div></div>
      <h1 class="logoBox"><img src="/ui/home_logo.webp" alt="The Sunken Covenant — a naval strategy game" draggable="false"></h1>
      <div class="accountBar setBar"><button type="button" class="plate" id="homeSet" data-keep="1" aria-expanded="false" aria-controls="homeMenu">Settings</button></div>
      <div class="homeMenu" id="homeMenu" hidden>
        <p class="opt">Language</p>
        <div class="seg" role="radiogroup" aria-label="Language" translate="no"><button type="button" data-keep="1" data-lang="en">English</button><button type="button" data-keep="1" data-lang="es">Español</button></div>
        <p class="opt">Sound</p>
        <div class="seg" role="radiogroup" aria-label="Sound"><button type="button" data-keep="1" data-snd="on">On</button><button type="button" data-keep="1" data-snd="off">Off</button></div>
        <div class="vols">${[['music', 'Music'], ['sfx', 'Effects'], ['ambience', 'Ambience'], ['ui', 'Interface']].map(([k, n]) => `<label><span>${n}</span><input type="range" min="0" max="1" step="0.05" data-vol="${k}" aria-label="${n}"></label>`).join('')}</div>
      </div>
      <div class="dock">
        <div class="steps">
          <section class="step" id="stepMode">
            <p class="num"><i>1</i><span>Kind of battle</span></p>
            <div class="choices two" role="radiogroup" aria-label="Kind of battle">
              <button type="button" class="choice" data-mode="classic" role="radio"><span class="pic" style="background-image:url(/ui/cards/broadside.webp)"></span>
                <span class="txt"><b>Classic</b><small>16×16 charts, a fleet of 5 ships and ${TURN_SECONDS.classic} s a turn</small></span></button>
              <button type="button" class="choice" data-mode="blitz" role="radio"><span class="pic" style="background-image:url(/ui/cards/fire.webp)"></span>
                <span class="txt"><b>Blitz</b><small>10×10 charts, a fleet of 4 ships and ${TURN_SECONDS.blitz} s a turn</small></span></button>
            </div>
            <p class="note" id="modeNote">In a friend's room, its captain has already chosen.</p>
          </section>
          <section class="step" id="stepFoe">
            <p class="num"><i>2</i><span>Your rival</span></p>
            <div class="choices three" role="radiogroup" aria-label="Your rival">
              <button type="button" class="choice" data-foe="bot" role="radio"><span class="pic" style="background-image:url(/ui/cards/turn.webp)"></span><span class="txt"><b>The machine</b><small>Sail now, alone</small></span></button>
              <button type="button" class="choice" data-foe="create" role="radio"><span class="pic" style="background-image:url(/ui/cards/spy.webp)"></span><span class="txt"><b>Create a room</b><small>Invite a friend</small></span></button>
              <button type="button" class="choice" data-foe="join" role="radio"><span class="pic" style="background-image:url(/ui/cards/sail.webp)"></span><span class="txt"><b>Join a room</b><small>With a friend's code</small></span></button>
            </div>
          </section>
          <section class="step" id="stepGo">
            <p class="num"><i>3</i><span>Captain's name</span></p>
            <div class="fields"><input id="code" maxlength="4" placeholder="CODE" aria-label="Room code" autocomplete="off" spellcheck="false" hidden><input id="capName" maxlength="20" autocomplete="off" placeholder="Sign your name" aria-label="Captain's name" spellcheck="false"></div>
            <button type="button" class="sail" id="go"><span>Set sail</span></button>
            <div class="invite" hidden>
              <p class="num"><span>Your room</span></p>
              <div class="drums" aria-label="Room code"></div>
              <div class="inviteBtns"><button type="button" class="ghost" id="copyCode" data-keep="1">Copy code</button><button type="button" class="ghost" id="copyLink" data-keep="1">Copy invite link</button></div>
              <p class="link" id="inviteLink"></p>
            </div>
          </section>
        </div>
        <p class="hStatus status" role="status"></p>
      </div>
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
      const vol = on.sound?.vol() ?? {};
      this.root.querySelectorAll<HTMLInputElement>('[data-vol]').forEach((i) => { i.value = String(vol[i.dataset.vol!] ?? 1); i.disabled = muted; });
    };
    const openSet = (open: boolean) => { menu.hidden = !open; setBtn.setAttribute('aria-expanded', String(open)); if (open) paintSet(); };
    setBtn.onclick = (e) => { e.stopPropagation(); openSet(menu.hidden === true); };
    addEventListener('pointerdown', (e) => { if (!menu.hidden && !menu.contains(e.target as Node) && e.target !== setBtn) openSet(false); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) openSet(false); });
    this.root.querySelectorAll<HTMLElement>('[data-lang]').forEach((b) => (b.onclick = () => { setLang(b.dataset.lang as Lang); paintSet(); }));
    this.root.querySelectorAll<HTMLElement>('[data-snd]').forEach((b) => (b.onclick = () => { if ((b.dataset.snd === 'off') !== (on.sound?.muted() ?? false)) on.sound?.toggle(); paintSet(); }));
    this.root.querySelectorAll<HTMLInputElement>('[data-vol]').forEach((i) => (i.oninput = () => on.sound?.setVol(i.dataset.vol as 'music', +i.value)));
    paintSet();
    this.q<HTMLElement>('#howLink').onclick = () => openHowTo();
    this.q<HTMLElement>('#ships3d').onclick = () => void openShipViewer();
    const name = this.q<HTMLInputElement>('#capName');
    try { name.value = localStorage.getItem('tsc:name') || ''; } catch { /* storage unavailable */ }
    // A signed-in captain's name fills the field (the corner bar also opens the Captain's Log).
    let filled = '';
    mountAccountBar(this.root, (n) => { if (!name.value.trim() || name.value === filled || name.value === localStorage.getItem('tsc:name')) { name.value = n; filled = n; } });
    const who = () => { const n = name.value.trim() || 'Captain'; try { localStorage.setItem('tsc:name', n); } catch { /* ignore */ } return n; };
    // The choices are remembered between visits.
    const kept = (k: string, d: string) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
    const keep = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } };
    let mode = (kept('tsc:mode', 'classic') === 'blitz' ? 'blitz' : 'classic') as Mode;
    let foe = kept('tsc:foe', 'bot') as 'bot' | 'create' | 'join';
    if (!online || !['bot', 'create', 'join'].includes(foe)) foe = 'bot';
    const GO: Record<typeof foe, string> = { bot: 'Set sail', create: 'Open the room', join: 'Join the battle' };
    const paint = () => {
      this.root.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => { const on = b.dataset.mode === mode; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
      this.root.querySelectorAll<HTMLElement>('[data-foe]').forEach((b) => { const on = b.dataset.foe === foe; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
      this.q<HTMLElement>('#stepMode').classList.toggle('moot', foe === 'join');
      this.q<HTMLElement>('#code').hidden = foe !== 'join';
      this.q('#stepGo .num span').textContent = foe === 'join' ? 'Room code and name' : "Captain's name";
      this.q('#go span').textContent = GO[foe];
    };
    this.root.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => (b.onclick = () => { mode = b.dataset.mode as Mode; keep('tsc:mode', mode); paint(); }));
    this.root.querySelectorAll<HTMLElement>('[data-foe]').forEach((b) => (b.onclick = () => {
      foe = b.dataset.foe as typeof foe; keep('tsc:foe', foe); paint();
      if (foe === 'join') this.q<HTMLInputElement>('#code').focus();
    }));
    paint();
    const go = () => {
      if (foe === 'bot') on.bot(who(), mode);
      else if (foe === 'create') on.create(who(), mode);
      else { const c = this.q<HTMLInputElement>('#code').value.trim().toUpperCase(); if (c.length === 4) on.join(who(), c); else { this.status('A room code has four characters.', true); this.q<HTMLInputElement>('#code').focus(); } }
    };
    this.q<HTMLElement>('#go').onclick = go;
    name.onkeydown = (e) => { if (e.key === 'Enter') go(); };
    this.q<HTMLInputElement>('#code').onkeydown = (e) => { if (e.key === 'Enter') go(); };
    this.pickFoe = (f) => { foe = f; paint(); };
    if (!online) {
      for (const sel of ['[data-foe=create]', '[data-foe=join]', '#code']) { const b = this.q<HTMLButtonElement>(sel); b.disabled = true; b.dataset.off = '1'; }
      this.status('Online rooms need a Firebase project — see docs/FIREBASE_SETUP.md.');
    }
  }

  show(v: boolean) { this.root.hidden = !v; if (v) { this.invite(false); this.busy(false); } }
  private pickFoe: (f: 'bot' | 'create' | 'join') => void = () => {};
  /** The room is open: the code takes the place of the name and the button. */
  private invite(on: boolean) {
    this.q<HTMLElement>('.invite').hidden = !on;
    this.q<HTMLElement>('#stepGo .fields').hidden = on; this.q<HTMLElement>('#go').hidden = on;
    this.q<HTMLElement>('#stepGo .num').hidden = on;
  }
  busy(b: boolean) { this.root.querySelectorAll<HTMLButtonElement>('button').forEach((x) => { if (!x.dataset.off && !x.dataset.keep) x.disabled = b; }); }
  status(text: string, err = false) { const s = this.q<HTMLElement>('.status'); s.textContent = text; s.classList.toggle('err', err); }
  /** The room is open: show its code in place of the join row, with ways to pass it on. */
  showCode(code: string) {
    this.q<HTMLElement>('.drums').innerHTML = [...code].map((c) => `<span>${c}</span>`).join('');
    const link = `${location.origin}/?join=${code}`;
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
    this.q<HTMLInputElement>('#capName').focus();
  }
}
