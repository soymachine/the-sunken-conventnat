// One game, two tables. A table is everything drawn over the sea: the hand, the panels, the notices. The desk
// (hud.ts) is laid out for a mouse and a wide window; the phone's (mobile/hud.ts) for a thumb. The rules, the 3D
// scene, the sounds and the words are shared: main.ts speaks to either through this interface.
import type { Hud } from './hud';

/** What any table must offer to main.ts. */
export type Table = Pick<Hud,
  | 'show' | 'update' | 'setPrefs' | 'log' | 'clearLog' | 'toggleLog' | 'herald' | 'heralding' | 'setHint' | 'tag'
  | 'setClock' | 'setLink' | 'setPhrases' | 'letter'
  | 'chooseCommander' | 'showRole' | 'setResults' | 'setRematch' | 'setVerdict'
  | 'aim' | 'helmBar' | 'undoButton' | 'shipMenu' | 'shipTip'
  | 'snapCard' | 'flyCard' | 'cardForKey' | 'standAside'>;

export type TableKind = 'desk' | 'mobile';

/**
 * Which table to lay: the phone's on a phone, the desk anywhere else. Settings can change it for good on this device;
 * `?ui=mobile` and `?ui=desktop` do so for as long as the tab lasts, through the reloads and address changes of a room.
 */
export function tableKind(search = location.search, store: Pick<Storage, 'getItem' | 'setItem'> | null = tabStore(), kept = chosen(), phone = onPhone()): TableKind {
  const asked = new URLSearchParams(search).get('ui');
  const kind = asked === 'mobile' ? 'mobile' : asked === 'desktop' ? 'desk' : null;
  try {
    if (kind) { store?.setItem('tsc:ui', kind); return kind; }
    const tab = store?.getItem('tsc:ui') ?? kept;
    return tab === 'mobile' || tab === 'desk' ? tab : phone ? 'mobile' : 'desk';
  } catch { return kind ?? 'desk'; }
}
/** A screen touched rather than pointed at. */
export const coarse = () => { try { return matchMedia('(pointer: coarse)').matches && matchMedia('(hover: none)').matches; } catch { return false; } };
/** A phone: touched, and no wider than a hand on its short side (tablets keep the desk). */
const onPhone = () => coarse() && Math.min(screen.width, screen.height) < 540;
const chosen = () => { try { return localStorage.getItem('tsc:table'); } catch { return null; } };
/** Settings: lay the other table from now on, on this device. */
export function chooseTable(kind: TableKind) {
  try { localStorage.setItem('tsc:table', kind); sessionStorage.setItem('tsc:ui', kind); } catch { /* storage unavailable */ }
  const u = new URL(location.href);
  u.searchParams.delete('ui');
  location.replace(u.href.split('#')[0]);
}
function tabStore() { try { return sessionStorage; } catch { return null; } }
