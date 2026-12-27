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
 * Which table to lay: the desk, or the phone's with `?ui=mobile` (`?ui=desktop` goes back). The choice lasts as
 * long as the tab, so it survives the reloads and address changes of a room.
 */
export function tableKind(search = location.search, store: Pick<Storage, 'getItem' | 'setItem'> | null = tabStore()): TableKind {
  const asked = new URLSearchParams(search).get('ui');
  const kind = asked === 'mobile' ? 'mobile' : asked === 'desktop' ? 'desk' : null;
  try {
    if (kind) { store?.setItem('tsc:ui', kind); return kind; }
    return store?.getItem('tsc:ui') === 'mobile' ? 'mobile' : 'desk';
  } catch { return kind ?? 'desk'; }
}
function tabStore() { try { return sessionStorage; } catch { return null; } }
