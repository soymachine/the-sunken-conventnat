// How a touch on the charts becomes an order. On the desk a click carries it out at once; on the phone, where a
// finger hides the square under it, the first touch only aims and nothing is sent until it is confirmed.
import type { Cell } from '../render/scene';

export interface Aiming {
  /** The square aimed at and waiting for its confirmation (always null on the desk). */
  readonly target: Cell | null;
  /** The chart was clicked or touched. */
  tap(cell: Cell): void;
  /** Carry out the order on the square aimed at; false when there is none. */
  confirm(): boolean;
  clear(): void;
}

/** The desk: a click is an order. */
export function atOnce(act: (cell: Cell) => void): Aiming {
  return { target: null, tap: act, confirm: () => false, clear: () => {} };
}

/** The phone: a touch aims, and only `confirm` acts. */
export function twoStep(act: (cell: Cell) => void): Aiming {
  let target: Cell | null = null;
  return {
    get target() { return target; },
    tap(cell) { target = { ...cell }; },
    confirm() {
      const at = target;
      if (!at) return false;
      // Forgotten before acting, so a double touch on the button cannot fire twice.
      target = null; act(at);
      return true;
    },
    clear() { target = null; },
  };
}
