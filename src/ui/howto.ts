// How to play: a sheet of short sections with pictures from real games and scenes painted on sailcloth (canvas.ts). Opened from the
// home and from Settings in a battle. Written in both languages here (the page translator leaves it alone).
import { getLang } from './i18n';
import { T, paintDamage, paintGlass, paintHelm, paintKraken, paintMaelstrom, paintWind } from './canvas';

/** What a section shows, in order: a paragraph, a picture from a real game, a painting, or the commanders' faces. */
type Block = (T | { img: string } | { paint: () => string } | { faces: true }) & {
  /** On the phone's table, whose controls and places are others: this paragraph or picture instead. */
  phone?: T | { img: string };
};
interface Section { title: T; body: Block[] }

const L = (t: T) => (getLang() === 'es' ? t.es : t.en);
const onPhone = () => document.documentElement.classList.contains('mob');

const SECTIONS: Section[] = [
  { title: { en: 'The aim', es: 'El objetivo' }, body: [
    { en: 'Two captains, two charts. Your fleet sails on the left one; the enemy\'s lies hidden on the right. You never see their ships: you find them by firing, looking and reasoning.', es: 'Dos capitanes, dos cartas. Tu flota navega en la de la izquierda; la enemiga se oculta en la de la derecha. Nunca ves sus barcos: los encuentras disparando, observando y razonando.',
      phone: { en: 'Two captains, two charts: yours, under “My fleet”, and the enemy\'s, under “Enemy waters”. You never see their ships: you find them by firing, looking and reasoning.', es: 'Dos capitanes, dos tableros: el tuyo, en «Mi flota», y el enemigo, en «Aguas enemigas». Nunca ves sus barcos: los encuentras disparando, observando y razonando.' } },
    { img: 'table', phone: { img: 'phone_table' } },
    { en: 'Classic: sink the whole enemy fleet before they sink yours, on 16×16 charts. Blitz: the same battle on 10×10 charts, with four ships a side and 30 seconds a turn.', es: 'Clásica: hunde toda la flota enemiga antes de que hundan la tuya, en cartas de 16×16. Rápida: la misma batalla en cartas de 10×10, con cuatro barcos por bando y 30 segundos por turno.' },
  ] },
  { title: { en: 'Deploy your fleet', es: 'Despliega tu flota' }, body: [
    { en: 'Before the battle, place your ships: click one to lift it, move it, and click to set it down. R turns it. When all is ready, turn the capstan.', es: 'Antes de la batalla coloca tus barcos: haz clic en uno para levantarlo, muévelo y vuelve a hacer clic para dejarlo. R lo gira. Cuando esté todo listo, gira el cabrestante.',
      phone: { en: 'Before the battle, place your ships: drag each one to where you want her. One button turns the last you touched, another deals the fleet at random. When all is ready, touch the wheel.', es: 'Antes de la batalla coloca tus barcos: arrastra cada uno a donde quieras. Un botón gira el último que tocaste y otro reparte la flota al azar. Cuando esté todo listo, toca el timón.' } },
    { img: 'deploy', phone: { img: 'phone_deploy' } },
    { en: 'Your deployment is sealed: neither captain can move ships in secret. At the end both fleets are revealed and every answer is checked.', es: 'Tu despliegue queda sellado: ningún capitán puede mover barcos a escondidas. Al final se revelan las dos flotas y se comprueba cada respuesta.' },
  ] },
  { title: { en: 'Your turn: action points', es: 'Tu turno: puntos de acción' }, body: [
    { en: 'Each turn you have 3 action points: the red seals under “Your turn”. Every card costs the points in its corner seal. Fire, Sail and Turn cost 1; bigger orders cost more.', es: 'Cada turno tienes 3 puntos de acción: los sellos rojos bajo «Tu turno». Cada carta cuesta los puntos de su sello. Fuego, Navegar y Virar cuestan 1; las órdenes mayores, más.',
      phone: { en: 'Each turn you have 3 action points: the red seals at the top. Every card costs the points in its corner seal. Fire, Sail and Turn cost 1; bigger orders cost more.', es: 'Cada turno tienes 3 puntos de acción: los sellos rojos de arriba. Cada carta cuesta los puntos de su sello. Fuego, Navegar y Virar cuestan 1; las órdenes mayores, más.' } },
    { img: 'hand', phone: { img: 'phone_hand' } },
    { en: 'Click a card, then the chart. Grey cards cannot be played now: hover one to see why. Set the hourglass down to end your turn early.', es: 'Haz clic en una carta de tu mano y luego en la carta náutica. Las grises no se pueden jugar ahora: pasa el ratón por una para ver por qué. Tumba el reloj de arena para acabar el turno antes.',
      phone: { en: 'Touch a card to read it, then a square. The view draws near: drag to correct your aim and confirm with the big button. Nothing is spent before that. A grey card tells you why it cannot be played now. The hourglass ends your turn.', es: 'Toca una carta para leerla y luego una casilla. La vista se acerca: arrastra para afinar y confirma con el botón grande. Hasta entonces no gastas nada. Una carta gris te dice por qué no se puede jugar ahora. El reloj de arena acaba el turno.' } },
  ] },
  { title: { en: 'Firing and damage', es: 'Disparar y daños' }, body: [
    { en: 'Fire at a square of enemy water and see what comes back. Hits pay doubloons, and sinking a ship pays more.', es: 'Dispara a una casilla de agua enemiga y mira qué responde. Los impactos dan doblones, y hundir un barco da más.' },
    { paint: paintDamage },
    { en: 'Ships do not sit still: one that has been hit may sail away before your next shot. The Ironclad\'s plate turns the first ball aside: it bounces off and falls on a square of open water, so you learn both.', es: 'Los barcos no se quedan quietos: uno tocado puede huir antes de tu próximo disparo. El blindaje del Acorazado desvía la primera bala: rebota y cae en una casilla de agua, y así sabes las dos cosas.' },
    { img: 'fire' },
  ] },
  { title: { en: 'Sailing and turning', es: 'Navegar y virar' }, body: [
    { en: 'Pick a ship and her orders appear beside her.', es: 'Elige un barco y sus órdenes aparecen a su lado.',
      phone: { en: 'Under “My fleet”, touch a ship and the helm opens below, with her orders.', es: 'En «Mi flota», toca un barco y se abre abajo el timón, con sus órdenes.' } },
    { paint: paintHelm },
    { en: 'With no room to swing, against an edge or another ship, she turns about another of her sections.', es: 'Si no tiene sitio, junto a un borde u otro barco, vira apoyándose en otra de sus secciones.' },
    { en: 'Turning costs 1 point; about costs 2 for the Ship of the Line and the Frigate, and a ship with two hits pays one more for any turn. Ctrl+Z takes back a move that left no trace.', es: 'Virar cuesta 1 punto; en redondo, 2 para el Navío y la Fragata, y un barco con dos impactos paga uno más por cualquier virada. Ctrl+Z deshace un movimiento que no dejó rastro.',
      phone: { en: 'Turning costs 1 point; about costs 2 for the Ship of the Line and the Frigate, and a ship with two hits pays one more for any turn. “Undo” takes back a move that left no trace.', es: 'Virar cuesta 1 punto; en redondo, 2 para el Navío y la Fragata, y un barco con dos impactos paga uno más por cualquier virada. «Deshacer» anula un movimiento que no dejó rastro.' } },
  ] },
  { title: { en: 'The wind', es: 'El viento' }, body: [
    { en: 'The wind veers every round: the brass compass at the top left shows where it blows.', es: 'El viento cambia cada ronda: la brújula de latón, arriba a la izquierda, dice hacia dónde sopla.',
      phone: { en: 'The wind veers every round: the arrow at the top shows where it blows. Touch it to read what that means.', es: 'El viento cambia cada ronda: la flecha de arriba dice hacia dónde sopla. Tócala para leer qué supone.' } },
    { paint: paintWind },
    { en: 'The Schooner and the Cutter can work their way into it, and the Ironclad has steam and ignores it. One round in five is a flat calm.', es: 'La Goleta y el Cúter sí pueden ceñir contra él, y el Acorazado va a vapor y lo ignora. Una ronda de cada cinco hay calma chicha.' },
  ] },
  { title: { en: 'Looking for the enemy', es: 'Buscar al enemigo' }, body: [
    { en: 'The Cutter\'s glass and the Spyglass count what lies in a 5×5 patch. The Long Glass shows a 2×2 patch exactly, until your turn ends.', es: 'El catalejo del Cúter y el del intendente cuentan lo que hay en una zona de 5×5. El anteojo muestra una de 2×2 con exactitud, hasta que acaba tu turno.' },
    { paint: paintGlass },
    { en: 'A fog bank answers only “?”. Buy glasses, fire ships, fog, repairs and sea currents from the quartermaster, under Money.', es: 'Un banco de niebla solo responde «?». Compra catalejos, brulotes, niebla, reparaciones y corrientes marinas al intendente, en Dinero.',
      phone: { en: 'A fog bank answers only “?”. Buy glasses, fire ships, fog, repairs and sea currents from the quartermaster: touch your doubloons, at the top right.', es: 'Un banco de niebla solo responde «?». Compra catalejos, brulotes, niebla, reparaciones y corrientes marinas al intendente: toca tus doblones, arriba a la derecha.' } },
  ] },
  { title: { en: 'Treasure, seals and the Kraken', es: 'Tesoros, sellos y el Kraken' }, body: [
    { en: 'Chests and red wax seals surface in your waters. Sail a ship onto one to take it: the enemy learns nothing of it.', es: 'En tus aguas afloran cofres y sellos de lacre rojo. Lleva un barco hasta uno para cogerlo: el enemigo no se entera.' },
    { img: 'treasure' },
    { en: 'Three covenant seals summon the Kraken under a 3×3 patch of enemy water. Each ship you lose also pays you one.', es: 'Tres sellos del pacto invocan al Kraken bajo una zona enemiga de 3×3. Cada barco que pierdes también te da uno.' },
    { paint: paintKraken },
  ] },
  { title: { en: 'Storms, tides and the maelstrom', es: 'Tormentas, mareas y el Maelstrom' }, body: [
    { en: 'Storm fronts cross the charts: no gun or glass works under them. Every five rounds the tide carries all treasure a square.', es: 'Los frentes de tormenta cruzan las cartas: bajo ellos no funcionan ni cañones ni catalejos. Cada cinco rondas la marea arrastra todos los tesoros una casilla.' },
    { en: 'From round 20 (12 in Blitz) the maelstrom swallows a ring of both charts every other round. The gauge at the top right counts down.', es: 'Desde la ronda 20 (12 en Rápida) el Maelstrom se traga un anillo de ambas cartas cada dos rondas. El indicador de arriba a la derecha lleva la cuenta.',
      phone: { en: 'From round 20 (12 in Blitz) the maelstrom swallows a ring of both charts every other round. The spiral at the top counts down.', es: 'Desde la ronda 20 (12 en Rápida) el Maelstrom se traga un anillo de ambas cartas cada dos rondas. La espiral de arriba lleva la cuenta.' } },
    { paint: paintMaelstrom },
    { en: 'A ship caught there is driven to the nearest open water as her captain\'s turn ends. Better to choose your berth before the sea does!', es: 'El barco atrapado acaba en el agua abierta más cercana al terminar el turno de su capitán. ¡Mejor elegir tú el fondeadero antes de que lo elija el mar!' },
  ] },
  { title: { en: 'Commanders', es: 'Comandantes' }, body: [
    { faces: true },
    { en: 'In Classic you lead a commander, chosen as the battle is set up. Each brings a power and a drawback, save the Tidewarden, who has neither. Both captains see each other\'s: hover one for the details.', es: 'En la Clásica llevas un comandante, que eliges al preparar la batalla. Cada uno trae un poder y una desventaja, salvo el Guardamareas, que no tiene ni lo uno ni lo otro. Los dos capitanes ven el del otro: pasa el ratón por uno para ver los detalles.',
      phone: { en: 'In Classic you lead a commander, chosen as the battle is set up. Each brings a power and a drawback, save the Tidewarden, who has neither. Touch your portrait, or the enemy fleet, for the details.', es: 'En la Clásica llevas un comandante, que eliges al preparar la batalla. Cada uno trae un poder y una desventaja, salvo el Guardamareas, que no tiene ni lo uno ni lo otro. Toca tu retrato, o la flota enemiga, para ver los detalles.' } },
    { en: 'Stormcaller: squalls that drive the enemy fleet. Spymaster: soundings that count the ship squares on a row or column. Gunmaster: shots that fly on after a hit. Deepspeaker: a Kraken for two seals.', es: 'Llamatormentas: turbonadas que empujan la flota enemiga. Maestro Espía: sondeos que cuentan las casillas con barco de una fila o columna. Artillero: disparos que siguen tras un impacto. Voz del Abismo: el Kraken con dos sellos.' },
  ] },
];

const UI = {
  title: { en: 'How to play', es: 'Cómo se juega' }, prev: { en: '‹ Back', es: '‹ Anterior' }, next: { en: 'Next ›', es: 'Siguiente ›' }, close: { en: 'Close', es: 'Cerrar' },
};
const FACES = ['tidewarden', 'stormcaller', 'spymaster', 'gunmaster', 'deepspeaker'];

const block = (b0: Block) => { const b: Block = (onPhone() && b0.phone) || b0; return ('paint' in b ? b.paint()
  : 'img' in b ? `<img src="/ui/howto/${b.img}${b.img.startsWith('phone') ? `_${getLang()}` : ''}.webp" alt="" class="shot${b.img === 'hand' ? ' wide' : ''}">`
  : 'faces' in b ? `<div class="faces">${FACES.map((f) => `<img src="/ui/cmd/${f}_face.webp" alt="">`).join('')}</div>`
  : `<p>${L(b)}</p>`); };

/** Open the guide (on the first section, or the one named). */
export function openHowTo(at = 0) {
  document.querySelector('.guide')?.remove();
  const box = document.body.appendChild(document.createElement('div'));
  box.className = 'guide';
  box.setAttribute('translate', 'no');
  let i = at;
  const draw = () => {
    const s = SECTIONS[i];
    box.innerHTML = `<div class="card" role="dialog" aria-modal="true" aria-labelledby="howHead">
      <button type="button" class="x" data-act="close" aria-label="${L(UI.close)}">×</button>
      <h2 id="howHead">${L(UI.title)}</h2>
      <div class="cols">
        <nav>${SECTIONS.map((q, k) => `<button type="button" data-go="${k}" class="${k === i ? 'on' : ''}"><i>${k + 1}</i>${L(q.title)}</button>`).join('')}</nav>
        <section>
          <h3>${L(s.title)}</h3>
          ${s.body.map(block).join('')}
        </section>
      </div>
      <div class="foot"><button type="button" class="plaque dark" data-act="prev" ${i === 0 ? 'disabled' : ''}>${L(UI.prev)}</button><span>${i + 1} / ${SECTIONS.length}</span>${i < SECTIONS.length - 1 ? `<button type="button" class="plaque" data-act="next">${L(UI.next)}</button>` : `<button type="button" class="plaque" data-act="close">${L(UI.close)}</button>`}</div>
    </div>`;
    box.querySelector('section')!.scrollTop = 0;
    // On a phone the sections are a strip along the top: keep the open one in sight.
    box.querySelector('nav .on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  };
  const close = () => { box.remove(); removeEventListener('keydown', key); };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowRight' && i < SECTIONS.length - 1) { i++; draw(); }
    if (e.key === 'ArrowLeft' && i > 0) { i--; draw(); }
  };
  box.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t === box) return close();
    const b = t.closest<HTMLElement>('button');
    if (!b) return;
    if (b.dataset.go) { i = +b.dataset.go; draw(); }
    if (b.dataset.act === 'prev' && i > 0) { i--; draw(); }
    if (b.dataset.act === 'next' && i < SECTIONS.length - 1) { i++; draw(); }
    if (b.dataset.act === 'close') close();
  });
  addEventListener('keydown', key);
  draw();
}
