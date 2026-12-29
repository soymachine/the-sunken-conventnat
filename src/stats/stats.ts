// The statistics desk: whether players finish their first battle, start another and come back. Reads the anonymous
// events of src/net/stats.ts; only administrators (admins/<uid> = true in the database) may.
import '../ui/fonts';
import '../clients/clients.css';
import './stats.css';
import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, User, browserLocalPersistence, browserPopupRedirectResolver, connectAuthEmulator, initializeAuth, onAuthStateChanged, signInWithEmailAndPassword, signInWithPopup, signOut } from 'firebase/auth';
import { connectDatabaseEmulator, endAt, get, getDatabase, limitToFirst, orderByKey, query, ref, startAt, update } from 'firebase/database';
import { firebaseConfigured, firebaseOptions, useEmulator } from '../net/firebase';
import { setStats, statsOn } from '../net/stats';
import { DAY, Ev, Part, battles, cameBack, commanders, daily, dayName, dropped, flatten, funnel, online, returned, share, sources, tutorials } from './figures';

/** The goals of the first phase (docs/plan-estrategico.md). */
const GOAL = { finish: 0.6, again: 0.35 };
/** Below this many cases a percentage says little. */
const FEW = 30;
const KEEP_DAYS = 400;

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const num = (n: number | null, d = 0) => (n === null ? '—' : new Intl.NumberFormat('es-ES', { maximumFractionDigits: d }).format(n));
const pct = (p: Part) => { const s = share(p); return s === null ? '—' : `${num(100 * s)} %`; };
const shortDay = (d: number) => new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(d * DAY));
const MODE: Record<string, string> = { classic: 'Clásica', blitz: 'Rápida', convoy: 'Convoy' };
const VS: Record<string, string> = { machine: 'la máquina', friend: 'un amigo', quick: 'un desconocido' };
const CMD: Record<string, string> = { none: 'Sin comandante', tidewarden: 'Guardamareas', stormcaller: 'Llamatormentas', spymaster: 'Maestro Espía', gunmaster: 'Artillero', deepspeaker: 'Voz del Abismo' };
const SRC: Record<string, string> = { direct: 'Directo', invite: 'Invitación de un amigo' };

document.body.innerHTML = '<div id="app"><p class="loading">Cargando…</p></div><div class="tip" hidden></div>';
const app = document.getElementById('app')!, tip = document.querySelector<HTMLElement>('.tip')!;
if (!firebaseConfigured) { app.innerHTML = '<p class="loading">Firebase no está configurado en esta compilación.</p>'; throw new Error('no firebase'); }

// The same Firebase app name as the portals desk, so signing in to one opens the other.
const fb = initializeApp(firebaseOptions(), 'crm');
const auth = initializeAuth(fb, { persistence: browserLocalPersistence, popupRedirectResolver: browserPopupRedirectResolver });
const db = getDatabase(fb);
if (useEmulator) { connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectDatabaseEmulator(db, '127.0.0.1', 9000); }

let all: Ev[] = [], span = 30, src = '', ui = '';
const today = () => Math.floor(Date.now() / DAY);
onAuthStateChanged(auth, (u) => (u ? void load(u) : login()));

function login(err = '') {
  app.innerHTML = `<form class="login card" autocomplete="on"><h1>Estadística</h1><p class="sub">The Sunken Covenant · acceso restringido</p>
    <label>Correo<input name="email" type="email" autocomplete="username"></label><label>Contraseña<input name="password" type="password" autocomplete="current-password"></label>
    ${err ? `<p class="err">${esc(err)}</p>` : ''}<button class="primary" type="submit">Entrar</button><p class="or">o</p><button class="google" type="button" id="google">Entrar con Google</button></form>`;
  app.querySelector<HTMLElement>('#google')!.onclick = () => void signInWithPopup(auth, new GoogleAuthProvider()).catch((e) => { if ((e as { code?: string }).code !== 'auth/popup-closed-by-user') login('No se pudo entrar con Google.'); });
  const f = app.querySelector('form')!;
  f.onsubmit = (e) => {
    e.preventDefault();
    const d = new FormData(f);
    void signInWithEmailAndPassword(auth, String(d.get('email')), String(d.get('password'))).catch(() => login('Correo o contraseña incorrectos.'));
  };
}

async function load(u: User) {
  app.innerHTML = '<p class="loading">Leyendo la estadística…</p>';
  try {
    all = flatten((await get(query(ref(db, 'stats'), orderByKey(), startAt(dayName(today() - span + 1))))).val());
  } catch (e) {
    const denied = /permission/i.test(String(e));
    app.innerHTML = denied
      ? `<div class="login card"><h1>Sin acceso</h1><p>La cuenta <b>${esc(u.email)}</b> no es administradora.</p><p class="sub">Añade su UID en la base de datos: <code>admins/${esc(u.uid)} = true</code></p><button id="out">Salir</button></div>`
      : '<div class="login card"><h1>Sin conexión</h1><p>No se pudo leer la estadística.</p><button id="again">Reintentar</button></div>';
    app.querySelector<HTMLElement>('#out')?.addEventListener('click', () => void signOut(auth));
    app.querySelector<HTMLElement>('#again')?.addEventListener('click', () => void load(u));
    return;
  }
  draw(u);
  void sweep();
}
/** What is older than the privacy policy allows goes, a few days at a time. */
async function sweep() {
  try {
    const old = await get(query(ref(db, 'stats'), orderByKey(), endAt(dayName(today() - KEEP_DAYS)), limitToFirst(20))), gone: Record<string, null> = {};
    old.forEach((d) => { gone[`stats/${d.key}`] = null; });
    if (Object.keys(gone).length) await update(ref(db), gone);
  } catch { /* another day */ }
}

/* ---------- the page ---------- */
const few = (p: Part) => (p.of < FEW ? ` · muestra pequeña` : '');
const goal = (name: string, p: Part, of: string, target?: number) => {
  const s = share(p), ok = target !== undefined && s !== null && s >= target;
  const state = target === undefined ? '' : p.of < FEW ? 'Faltan datos' : ok ? '✓ Objetivo cumplido' : '✗ Por debajo del objetivo';
  return `<div class="goal"><div>${name}<br><small>${num(p.is)} de ${num(p.of)} ${of}${few(p)}</small></div><div class="st"><b>${pct(p)}</b><br><small>${state}${target === undefined ? '' : ` (${num(target * 100)} %)`}</small></div></div>`;
};
const hbar = (label: string, n: number, max: number, val: string, short = false) => `<div class="hb${short ? ' short' : ''}" data-tip="${esc(`${label}\n${val}`)}"><span>${esc(label)}</span><span class="track"><span class="fill" style="display:block;width:${max ? Math.min(100, (100 * n) / max) : 0}%"></span></span><span class="val">${val}</span></div>`;
const table = (head: string[], rows: (string | number)[][], left = 1) => (rows.length ? `<div class="scroll"><table><tr>${head.map((h, i) => `<th${i >= left ? ' class="n"' : ''}>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c, i) => `<td${i >= left ? ' class="n"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div>` : '<p class="empty">Todavía no hay datos.</p>');
const sel = (id: string, name: string, opts: [string, string][], cur: string) => `<label>${name}<select id="${id}">${opts.map(([v, t]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;

function dayChart(rows: ReturnType<typeof daily>) {
  const W = 1060, H = 170, L = 30, B = 22, max = Math.max(4, ...rows.map((r) => r.fresh + r.back)), y = (n: number) => (n / max) * (H - B - 10), step = (W - L) / rows.length, w = Math.min(24, Math.max(2, step - 2)), every = Math.ceil(rows.length / 10);
  return `<svg class="days" viewBox="0 0 ${W} ${H}" role="img" aria-label="Visitas por día, nuevas y de vuelta">
    ${[max, Math.round(max / 2)].map((v) => `<line x1="${L}" x2="${W}" y1="${H - B - y(v)}" y2="${H - B - y(v)}" stroke="rgba(26,18,8,.12)"/><text x="${L - 6}" y="${H - B - y(v) + 4}" text-anchor="end">${v}</text>`).join('')}
    ${rows.map((r, i) => {
      const x = L + i * step + (step - w) / 2, a = y(r.fresh), b = y(r.back), base = H - B, gap = a && b ? 2 : 0;
      return `<g data-tip="${esc(`${shortDay(r.day)}\nNuevos: ${r.fresh}\nDe vuelta: ${r.back}\nBatallas: ${r.fights}`)}"><rect x="${L + i * step}" y="0" width="${step}" height="${base}" fill="transparent"/>
        <rect x="${x}" y="${base - a}" width="${w}" height="${a}" fill="var(--new)"/><rect x="${x}" y="${base - a - b}" width="${w}" height="${Math.max(0, b - gap)}" fill="var(--back)"/></g>
        ${i % every === 0 ? `<text x="${L + i * step + step / 2}" y="${H - 5}" text-anchor="middle">${shortDay(r.day)}</text>` : ''}`;
    }).join('')}
    <line x1="${L}" x2="${W}" y1="${H - B}" y2="${H - B}" stroke="rgba(26,18,8,.4)"/></svg>`;
}

function draw(u: User) {
  const evs = all.filter((e) => (!src || e.src === src) && (!ui || e.ui === ui));
  const f = funnel(evs), bs = battles(evs), tut = tutorials(evs), on = online(evs), dr = dropped(evs), days = daily(evs, today() - span + 1, today());
  const from = { of: f.visited, is: f.visited };
  const step = (label: string, n: number) => hbar(label, n, f.visited, `${num(n)} · ${pct({ of: from.of, is: n })}`);
  const begun = bs.reduce((n, b) => n + b.begun, 0), human = bs.filter((b) => b.vs !== 'machine').reduce((n, b) => n + b.begun, 0), over = bs.reduce((n, b) => n + b.finished, 0);
  const maxDrop = Math.max(...dr.map((d) => d.n)), srcs = sources(all.filter((e) => !ui || e.ui === ui));
  app.innerHTML = `
    <header><div><h1>Estadística</h1><p class="sub">The Sunken Covenant · días contados en hora UTC</p></div><div class="who">${esc(u.email)} <button type="button" id="out">Salir</button></div></header>
    <div class="bar">${sel('span', 'Periodo', [['7', '7 días'], ['30', '30 días'], ['90', '90 días'], ['365', 'Un año']], String(span))}
      ${sel('src', 'Origen', [['', 'Todos'], ...[...new Set(all.map((e) => e.src))].sort().map((s) => [s, SRC[s] ?? s] as [string, string])], src)}
      ${sel('ui', 'Mesa', [['', 'Todas'], ['desk', 'Ordenador'], ['phone', 'Móvil y tableta']], ui)}
      <button type="button" id="reload">Actualizar</button>
      <button type="button" id="mine" class="mine" aria-pressed="${!statsOn()}">${statsOn() ? 'No contar este navegador' : '✓ Este navegador no se cuenta'}</button></div>
    <div class="tiles">
      <div class="card tile"><span>Jugadores nuevos</span><b>${num(f.visited)}</b></div>
      <div class="card tile"><span>Batallas empezadas</span><b>${num(begun)}</b><small>cada jugador cuenta la suya</small></div>
      <div class="card tile"><span>Batallas terminadas</span><b>${pct({ of: begun, is: over })}</b><small>${num(over)} de ${num(begun)}</small></div>
      <div class="card tile"><span>Contra personas</span><b>${pct({ of: begun, is: human })}</b><small>${num(human)} de ${num(begun)}</small></div>
    </div>
    <div class="grid">
      <section class="card"><h3>Las dos preguntas de la fase 1</h3>
        ${goal('Terminan la primera batalla', { of: f.fought, is: f.finished }, 'que la empezaron', GOAL.finish)}
        ${goal('Empiezan otra', { of: f.finished, is: f.again }, 'que terminaron la primera', GOAL.again)}</section>
      <section class="card"><h3>¿Vuelven?</h3>
        ${goal('Al día siguiente', returned(evs, 1, today()), 'nuevos')}${goal('Justo a los 7 días', returned(evs, 7, today()), 'nuevos')}${goal('Cualquier otro día, hasta hoy', cameBack(evs), 'nuevos')}</section>
      <section class="card wide"><h3>La primera visita, paso a paso</h3><p class="sub">Porcentaje sobre los jugadores nuevos del periodo.</p>
        ${step('Llegan a la portada', f.visited)}${step('Abren una batalla', f.opened)}${step('Colocan la flota y luchan', f.fought)}${step('Terminan la batalla', f.finished)}${step('Empiezan la segunda', f.again)}</section>
      <section class="card wide"><h3>Visitas por día</h3><div class="legend"><span><i style="background:var(--new)"></i>Nuevos</span><span><i style="background:var(--back)"></i>De vuelta</span></div><div class="scroll">${dayChart(days)}</div>
        <details><summary>Ver en tabla</summary>${table(['Día', 'Nuevos', 'De vuelta', 'Batallas'], days.filter((d) => d.fresh + d.back + d.fights).reverse().map((d) => [shortDay(d.day), d.fresh, d.back, d.fights]))}</details></section>
      <section class="card wide"><h3>Batallas</h3><p class="sub">Rondas y minutos: la mediana de las terminadas.</p>
        ${table(['Batalla', 'Empezadas', 'Terminadas', 'Rendiciones', 'Rondas', 'Minutos', 'Victorias'], bs.map((b) => [`${MODE[b.mode] ?? b.mode} contra ${VS[b.vs] ?? b.vs}`, num(b.begun), pct({ of: b.begun, is: b.finished }), num(b.quit), num(b.rounds, 1), num(b.mins, 1), pct({ of: b.finished, is: b.wins })]))}</section>
      <section class="card"><h3>En qué ronda se dejan</h3><p class="sub">Rendirse o cerrar la página; quien la cierra puede volver después.</p>${maxDrop ? dr.map((d) => hbar(d.label, d.n, maxDrop, num(d.n), true)).join('') : '<p class="empty">Todavía no hay datos.</p>'}</section>
      <section class="card"><h3>Tutorial</h3>${goal('Lo completan', { of: tut.all, is: tut.done }, 'que lo cierran')}${goal('Lo saltan', { of: tut.all, is: tut.skipped }, 'que lo cierran')}
        ${tut.steps.length ? `<p class="sub">Paso en el que lo dejan</p>${tut.steps.map(([s, n]) => hbar(`Paso ${s}`, n, Math.max(...tut.steps.map((x) => x[1])), num(n), true)).join('')}` : ''}</section>
      <section class="card"><h3>Encontrar rival</h3>${goal('Búsquedas con rival', { of: on.seeks, is: on.found }, `búsquedas${on.wait === null ? '' : ` · espera mediana ${num(on.wait)} s`}`)}${goal('Salas de amigos que acaban en batalla', { of: on.rooms, is: on.joined }, 'salas abiertas')}</section>
      <section class="card"><h3>Comandantes</h3>${table(['Comandante', 'Batallas', 'Victorias'], commanders(evs).map((r) => [CMD[r.cmd] ?? r.cmd, num(r.n), pct({ of: r.over, is: r.wins })]))}</section>
      <section class="card wide"><h3>De dónde vienen</h3><p class="sub">Para medir un enlace tuyo, añádele <code>?src=nombre</code>.</p>
        ${table(['Origen', 'Nuevos', 'Luchan', 'Terminan', 'Repiten', 'Vuelven otro día'], srcs.map((s) => [SRC[s.src] ?? s.src, num(s.visited), num(s.fought), num(s.finished), num(s.again), pct(s.back)]))}</section>
    </div>`;
  const q = <T extends HTMLElement>(s: string) => app.querySelector<T>(s)!;
  q('#out').onclick = () => void signOut(auth);
  q('#reload').onclick = () => void load(u);
  q('#mine').onclick = () => { setStats(!statsOn(), false); draw(u); };
  q<HTMLSelectElement>('#span').onchange = (e) => { span = +(e.target as HTMLSelectElement).value; src = ''; void load(u); };
  q<HTMLSelectElement>('#src').onchange = (e) => { src = (e.target as HTMLSelectElement).value; draw(u); };
  q<HTMLSelectElement>('#ui').onchange = (e) => { ui = (e.target as HTMLSelectElement).value; draw(u); };
}
addEventListener('pointermove', (e) => {
  const t = (e.target as Element | null)?.closest?.<HTMLElement>('[data-tip]');
  tip.hidden = !t;
  if (!t) return;
  tip.textContent = t.getAttribute('data-tip');
  tip.style.left = `${Math.min(innerWidth - tip.offsetWidth - 8, e.clientX + 14)}px`; tip.style.top = `${Math.min(innerHeight - tip.offsetHeight - 8, e.clientY + 14)}px`;
});
