// The guided first battle, as it is played with a thumb: the same lessons as the desk's (tutorial.ts), in the order and
// the words of the phone's table. Short notes: on a phone, every line hides a row of the chart.
import type { Client, Msg } from '../../game/engine';
import { Rect, Step, el } from '../tutorial';
import { L } from './hud';

export function phoneSteps(chart: (side: 'own' | 'enemy') => Rect | null): Step[] {
  const mine = (c: Client, since: Msg[], ...t: Msg['t'][]) => since.some((m) => m.by === c.me && t.includes(m.t));
  const battle = (c: Client) => c.pub.phase === 'battle' && c.myTurn, able = (c: Client) => battle(c) && c.pub.ap > 0;
  const ownInView = () => !!document.querySelector('.mTabs [data-side=own][aria-selected=true]');
  const s = (title: [string, string], text: [string, string], rest: Omit<Step, 'title' | 'text'>): Step => ({ get title() { return L(...title); }, get text() { return L(...text); }, ...rest });
  return [
    s(['Your fleet', 'Tu flota'], ['These are your ships; the enemy cannot see them. Drag one to wherever you want her.', 'Estos son tus barcos; el enemigo no los ve. Arrastra uno a donde quieras.'],
      { at: () => chart('own'), when: (c) => c.pub.phase === 'placement' }),
    s(['Ready to sail', 'Listos para zarpar'], ['Turn the last ship you touched, or deal the fleet at random. When you like it, touch the wheel.', 'Gira el último barco que tocaste o reparte la flota al azar. Cuando te guste, toca el timón.'],
      { at: () => el('.placing'), when: (c) => c.pub.phase === 'placement', done: (c) => c.side.ready }),
    s(['Action points', 'Puntos de acción'], ['You have three a turn: these seals. Each card shows what it costs.', 'Tienes tres por turno: estos sellos. Cada carta lleva escrito lo que cuesta.'],
      { at: () => el('#apSeals'), when: battle }),
    s(['Fire!', '¡Fuego!'], ['Touch a square: the view draws near. Drag to correct your aim, then press “Fire!”. A ring is only water; flames, a ship.', 'Toca una casilla y la vista se acerca. Arrastra para afinar y pulsa «¡Fuego!». Un anillo es solo agua; las llamas, un barco.'],
      { at: () => (ownInView() ? el('.mTabs [data-side=enemy]') : chart('enemy')), when: able, done: (c, m) => mine(c, m, 'attack') }),
    s(['Make sail', 'A toda vela'], ['Ships move too. Open “My fleet”, touch a ship and give her an order at the helm. The wind can stop her: its arrow is at the top.', 'Los barcos también se mueven. Abre «Mi flota», toca uno y dale una orden en el timón. El viento puede frenarlo: su flecha está arriba.'],
      { at: () => (ownInView() ? chart('own') : el('.mTabs [data-side=own]')), when: able, done: (c, m) => m.some((q) => q.by === c.me && (q.t === 'move' || q.t === 'endTurn')) }),
    s(['Your hand', 'Tu mano'], ['Slide the cards to see them all and touch one to read it. Nothing is spent until you confirm.', 'Desliza las cartas para verlas todas y toca una para leerla. No gastas nada hasta que confirmas.'],
      { at: () => el('#belt'), when: battle }),
    s(['Money and the Kraken', 'Dinero y el Kraken'], ['Hits and treasure pay doubloons: touch here to spend them. Three covenant seals summon the Kraken.', 'Los impactos y los tesoros dan doblones: toca aquí para gastarlos. Tres sellos del pacto invocan al Kraken.'],
      { at: () => el('#mPurse'), when: battle }),
    s(['End your turn', 'Acaba el turno'], ['Touch the hourglass when you are done. The points you do not use are lost.', 'Toca el reloj de arena cuando termines. Los puntos que no uses se pierden.'],
      { at: () => el('#endTurn'), when: battle, done: (c, m) => mine(c, m, 'endTurn') }),
    s(['The enemy moves', 'Mueve el enemigo'], ['When they fire, the view goes to your fleet. The log and the rules are in this menu. Sink their whole fleet. Fair winds!', 'Cuando dispara, la vista pasa a tu flota. En este menú están la bitácora y las reglas. Hunde toda su flota. ¡Buen viento!'],
      { at: () => el('.mMenuBtn'), when: (c) => c.pub.phase === 'battle' }),
  ];
}
