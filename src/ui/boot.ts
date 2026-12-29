// The loading screen: the title and a brass bar over the home while the ships, the card pictures and the type
// come in, so nothing pops in afterwards. It never holds the game back more than a few seconds.
import { loadPropModels, loadShipModels } from '../render/ships';

const CARDS = ['fire', 'sail', 'turn', 'broadside', 'chain', 'spy', 'spyglass', 'longglass', 'fireship', 'fog', 'shipwright', 'winds', 'current', 'pact', 'kraken',
  'squall', 'gale', 'sound', 'double', 'bindLater', 'bindSooner', 'escort', 'reckoning'];
const CARD_ART = [...CARDS.map((n) => `/ui/cards/${n}.webp`), '/ui/card.webp', '/ui/card_kraken.webp', '/ui/ap_seal.webp'];
const PORT =
  // The home's painting, in the size the home will show (see home.css).
  matchMedia('(min-width: 2200px), (min-resolution: 1.5dppx) and (min-width: 1300px)').matches ? '/ui/home_bg_full.webp' : '/ui/home_bg.webp';
const PHONE_PORT = () => (matchMedia('(min-width: 700px) and (min-height: 600px)').matches ? '/ui/home_bg.webp' : matchMedia('(orientation: landscape)').matches ? '/ui/phone/home_wide.webp' : '/ui/phone/home_tall.webp');

/** On a phone the port opens as soon as it can be seen; what only a battle needs goes on coming in behind it. */
export function boot(phone = false): Promise<void> {
  const veil = document.body.appendChild(document.createElement('div'));
  veil.id = 'boot';
  veil.innerHTML = `<div class="bootIn"><h1><img src="${phone ? '/ui/phone/home_logo.webp' : '/ui/home_logo.webp'}" alt="The Sunken Covenant" onload="this.classList.add('in')"></h1><div class="bar"><i></i></div><p>Weighing anchor…</p></div>`;
  const bar = veil.querySelector<HTMLElement>('.bar i')!;
  const picture = (src: string) => new Promise<void>((ok) => { const i = new Image(); i.onload = i.onerror = () => ok(); i.src = src; });
  const fonts = document.fonts?.ready ?? Promise.resolve();
  const jobs: Promise<unknown>[] = phone ? [fonts, picture(PHONE_PORT()), picture('/ui/phone/home_logo.webp')]
    : [loadShipModels(), loadPropModels(), fonts, ...CARD_ART.map(picture), picture(PORT)];
  let done = 0;
  for (const j of jobs) void j.finally(() => { done++; bar.style.width = `${Math.round((100 * done) / jobs.length)}%`; });
  const all = Promise.allSettled(jobs), late = new Promise((ok) => setTimeout(ok, 9000));
  return Promise.race([all, late]).then(() => {
    bar.style.width = '100%';
    if (phone) CARD_ART.forEach((src) => void picture(src));
    veil.classList.add('gone');
    setTimeout(() => veil.remove(), 700);
  });
}
