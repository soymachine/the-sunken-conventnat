import { describe, expect, it } from 'vitest';
import type { Cell } from '../render/scene';
import { atOnce, twoStep } from './aiming';
import { tableKind } from './table';

const at = (x: number, y: number): Cell => ({ side: 'enemy', x, y });

describe('aiming', () => {
  it('acts at once on the desk', () => {
    const shots: Cell[] = [], a = atOnce((c) => shots.push(c));
    a.tap(at(1, 2));
    expect(shots).toEqual([at(1, 2)]);
    expect(a.confirm()).toBe(false);
  });
  it('never fires on the phone without a confirmation, and only at the last square aimed at', () => {
    const shots: Cell[] = [], a = twoStep((c) => shots.push(c));
    expect(a.confirm()).toBe(false);
    a.tap(at(1, 2)); a.tap(at(3, 4));
    expect(shots).toEqual([]);
    expect(a.confirm()).toBe(true);
    expect(shots).toEqual([at(3, 4)]);
  });
  it('fires once however many times the button is touched, and not after a cancel', () => {
    const shots: Cell[] = [], a = twoStep((c) => shots.push(c));
    a.tap(at(5, 5)); a.confirm(); a.confirm();
    expect(shots).toHaveLength(1);
    a.tap(at(6, 6)); a.clear();
    expect(a.confirm()).toBe(false);
    expect(shots).toHaveLength(1);
  });
});

describe('the choice of table', () => {
  const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
  it('is the desk unless the phone is asked for, and lasts as long as the tab', () => {
    const s = store();
    expect(tableKind('', s)).toBe('desk');
    expect(tableKind('?ui=mobile', s)).toBe('mobile');
    expect(tableKind('', s)).toBe('mobile');
    expect(tableKind('?ui=desktop', s)).toBe('desk');
    expect(tableKind('', s)).toBe('desk');
  });
  it('a phone gets its own table, unless Settings or the address say otherwise', () => {
    expect(tableKind('', null, null, true)).toBe('mobile');
    expect(tableKind('', null, 'desk', true)).toBe('desk');
    expect(tableKind('', null, 'mobile', false)).toBe('mobile');
    expect(tableKind('?ui=desktop', null, null, true)).toBe('desk');
  });
});
