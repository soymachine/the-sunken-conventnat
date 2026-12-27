// The game as an app on a phone: the whole screen up to the notch, the screen kept awake in battle, and an offer to
// install it. Nothing here is needed to play: where a browser lacks any of it, the game goes on without.

type InstallEvent = Event & { prompt(): Promise<unknown>; userChoice: Promise<{ outcome: string }> };
let ask: InstallEvent | null = null;
const listeners = new Set<() => void>();

/** Run as an app already (from the home screen)? */
export const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** How this phone can install the game: with a button, by hand from Safari's Share menu, or not at all. */
export function installWay(): 'button' | 'share' | null {
  if (installed()) return null;
  if (ask) return 'button';
  return /iPhone|iPod|iPad/.test(navigator.userAgent) ? 'share' : null;
}
export function onInstallChange(f: () => void) { listeners.add(f); }
export async function install() {
  const e = ask;
  if (!e) return;
  ask = null; // the browser lets it be used once
  await e.prompt().catch(() => {});
  listeners.forEach((f) => f());
}

/** Lay the page out for a phone, up to its edges: the table's own margins keep clear of the notch (--m-in-*). */
export function phonePage() {
  document.documentElement.classList.add('mob');
  const view = document.querySelector<HTMLMetaElement>('meta[name=viewport]');
  if (view) view.content = 'width=device-width, initial-scale=1, viewport-fit=cover';
  // Kept for our own button in Settings, rather than the browser's banner over the port.
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e as InstallEvent; listeners.forEach((f) => f()); });
  addEventListener('appinstalled', () => { ask = null; listeners.forEach((f) => f()); });
}

/** A phone left on the table may sleep: this long without a touch and the screen is let go. */
export const AWAKE_MS = 180_000;
/** Keep the screen on while `wanted` holds and somebody is there. */
export function keepAwake(wanted: () => boolean) {
  if (!('wakeLock' in navigator)) return;
  let lock: WakeLockSentinel | null = null, asking = false, touched = Date.now();
  const look = async () => {
    const want = wanted() && !document.hidden && Date.now() - touched < AWAKE_MS;
    if (want && !lock && !asking) {
      asking = true;
      try {
        const l = await navigator.wakeLock.request('screen');
        lock = l; l.addEventListener('release', () => { if (lock === l) lock = null; });
      } catch { /* low battery, or not allowed: the phone decides */ }
      asking = false;
    } else if (!want && lock) { const l = lock; lock = null; void l.release().catch(() => {}); }
  };
  addEventListener('pointerdown', () => { touched = Date.now(); void look(); }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) touched = Date.now(); void look(); });
  setInterval(look, 5000);
}
