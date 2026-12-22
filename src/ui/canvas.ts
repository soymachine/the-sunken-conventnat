// The guide's pictures: small scenes in ink and wash on a scrap of sailcloth, drawn here as SVG so that their words
// follow the player's language. They share the look of the order cards: brown ink, ochre cloth, slate-blue water.
import { getLang } from './i18n';

export type T = { en: string; es: string };
const INK = '#2a1a0c', WAX = '#a62d20', SLATE = '#4d7482', DEEP = '#24404d', GREEN = '#3c6b43', GOLD = '#c08a2c';
const L = (t: T) => (getLang() === 'es' ? t.es : t.en);
const f = (n: number) => +n.toFixed(1);

/** The same picture every time: a small seeded generator for the brush's accidents. */
function dice(seed: number) { let a = seed; return (lo = 0, hi = 1) => { a = (a * 16807) % 2147483647; return lo + (a / 2147483647) * (hi - lo); }; }

/* ---------- the cloth, the brush and the pen ---------- */
const DEFS = `<defs>
  <filter id="cvPen" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".045" numOctaves="2" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="3.2" xChannelSelector="R" yChannelSelector="G"/></filter>
  <filter id="cvWash" x="-12%" y="-12%" width="124%" height="124%">
    <feTurbulence type="fractalNoise" baseFrequency=".022" numOctaves="4" seed="9" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="16" xChannelSelector="R" yChannelSelector="G" result="s"/>
    <feMorphology in="s" operator="erode" radius="2.2" result="in"/><feGaussianBlur in="in" stdDeviation="2.4" result="soft"/>
    <feComposite in="s" in2="soft" operator="out" result="rim"/>
    <feColorMatrix in="n" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.4 0 0 0 -.38" result="pig"/>
    <feComposite in="s" in2="pig" operator="in" result="body"/>
    <feMerge><feMergeNode in="body"/><feMergeNode in="rim"/></feMerge></filter>
  <filter id="cvEdge" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".06" numOctaves="3" seed="2" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="7" xChannelSelector="R" yChannelSelector="G"/></filter>
  <filter id="cvWeft" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".035 .42" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 .22  0 0 0 0 .13  0 0 0 0 .05  1.9 0 0 0 -.72"/></filter>
  <filter id="cvWarp" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".42 .035" numOctaves="2" seed="11"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 .95  0 0 0 0 .8  1.9 0 0 0 -.72"/></filter>
  <filter id="cvStain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".009" numOctaves="3" seed="21"/><feColorMatrix values="0 0 0 0 .42  0 0 0 0 .25  0 0 0 0 .08  0 2 0 0 -.85"/></filter>
  <radialGradient id="cvAge" cx=".5" cy=".48" r=".72"><stop offset=".55" stop-color="#6b4518" stop-opacity="0"/><stop offset="1" stop-color="#5a3612" stop-opacity=".5"/></radialGradient>
  <radialGradient id="cvTack" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#f6dc93"/><stop offset=".5" stop-color="#a97b2c"/><stop offset="1" stop-color="#4a300c"/></radialGradient>
  <pattern id="cvHatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><path d="M0 0 V5" stroke="${INK}" stroke-width="1"/></pattern>
</defs>`;

/** A piece of sailcloth tacked down by its corners, with the picture on it; the weave shows through the paint. */
function cloth(w: number, h: number, alt: T, inner: string) {
  const r = dice(w * 7 + h), e: string[] = [];
  // A cut edge, never quite straight, with a loose thread here and there.
  for (let x = 8; x < w - 8; x += 28) e.push(`${f(x)} ${f(r(5, 9))}`);
  for (let y = 8; y < h - 8; y += 28) e.push(`${f(w - r(5, 9))} ${f(y)}`);
  for (let x = w - 8; x > 8; x -= 28) e.push(`${f(x)} ${f(h - r(5, 9))}`);
  for (let y = h - 8; y > 8; y -= 28) e.push(`${f(r(5, 9))} ${f(y)}`);
  const threads = Array.from({ length: 16 }, () => { const s = r() < 0.5, x = r(14, w - 14), y = s ? 7 : h - 7, d = s ? -1 : 1; return `M${f(x)} ${y} q ${f(r(-4, 4))} ${3 * d} ${f(r(-5, 5))} ${f(r(5, 8) * d)}`; }).join('');
  // The lettering goes on last, over the weave, so that it stays easy to read.
  const text = /<text[\s\S]*?<\/text>/g, lettering = (inner.match(text) ?? []).join(''), paint = inner.replace(text, '');
  const shape = `M${e.join('L')}Z`, all = `x="0" y="0" width="${w}" height="${h}"`;
  return `<svg viewBox="0 0 ${w} ${h}" class="diagram" role="img" aria-label="${L(alt)}">${DEFS}
  <clipPath id="cvCut"><path d="${shape}"/></clipPath>
  <path d="${threads}" stroke="#b89a62" stroke-width="1.1" fill="none"/>
  <path d="${shape}" fill="#dcc592" filter="url(#cvEdge)"/>
  <g clip-path="url(#cvCut)"><rect ${all} filter="url(#cvStain)" opacity=".5"/>${paint}
    <g style="pointer-events:none"><rect ${all} filter="url(#cvWeft)" opacity=".5"/><rect ${all} filter="url(#cvWarp)" opacity=".34"/><rect ${all} fill="url(#cvAge)"/></g>${lettering}</g>
  ${[[19, 19], [w - 19, 19], [19, h - 19], [w - 19, h - 19]].map(([x, y]) => `<ellipse cx="${x + 1.5}" cy="${y + 2.5}" rx="6" ry="5.5" fill="#1a0f05" opacity=".45"/><circle cx="${x}" cy="${y}" r="5" fill="url(#cvTack)" stroke="#3a240a" stroke-width=".8"/>`).join('')}
</svg>`;
}

const pen = (inner: string, w = 1.6, color = INK, extra = '') => `<g filter="url(#cvPen)" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}>${inner}</g>`;
const wash = (inner: string, color: string, o = 0.6) => `<g filter="url(#cvWash)" fill="${color}" opacity="${o}">${inner}</g>`;
/** Words in the pen's hand; `|` breaks the line. */
const words = (x: number, y: number, t: T, color = INK, anchor = 'middle', size = 20) => `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" text-anchor="${anchor}" font-family="var(--body), Georgia, serif" font-style="italic">${L(t).split('|').map((s, i) => `<tspan x="${x}" dy="${i ? size * 1.12 : 0}">${s}</tspan>`).join('')}</text>`;

/** Painted water with the pen's little waves on it. */
function sea(x: number, y: number, w: number, h: number, seed = 3, o = 0.62) {
  const r = dice(seed * 911), n = Math.round((w * h) / 1500);
  const waves = Array.from({ length: n }, () => { const a = x + r(8, w - 26), b = y + r(8, h - 8), k = r(6, 10); return `<path d="M${f(a)} ${f(b)} q ${f(k / 2)} -4 ${f(k)} 0 t ${f(k)} 0"/>`; }).join('');
  const pools = Array.from({ length: Math.max(2, Math.round(n / 5)) }, () => `<ellipse cx="${f(x + r(20, w - 20))}" cy="${f(y + r(12, h - 12))}" rx="${f(r(18, 44))}" ry="${f(r(7, 15))}"/>`).join('');
  return wash(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/>`, SLATE, o) + wash(pools, DEEP, 0.24) + pen(waves, 1, DEEP, 'opacity=".55"');
}
/** The chart's squares, ruled by hand. */
function grid(x: number, y: number, cols: number, rows: number, u: number, o = 0.55) {
  let d = '';
  for (let i = 0; i <= cols; i++) d += `M${x + i * u} ${y - 2}V${y + rows * u + 2}`;
  for (let j = 0; j <= rows; j++) d += `M${x - 2} ${y + j * u}H${x + cols * u + 2}`;
  return pen(`<path d="${d}"/>`, 1.1, INK, `opacity="${o}"`);
}

/* ---------- ships and what befalls them ---------- */
type Mark = '' | 'hit' | 'hole';
const at = (x: number, y: number, deg: number, inner: string, extra = '') => `<g transform="translate(${f(x)} ${f(y)}) rotate(${deg})" ${extra}>${inner}</g>`;

/** A ship seen from the masthead, `n` squares of `u` long, her middle at 0,0 and her bow to the right. */
function vessel(n: number, u: number, marks: Mark[] = [], ghost = false, line = INK) {
  const a = (n * u) / 2 - u * 0.12, b = u * 0.25;
  const hull = `M${f(-a)} ${f(-b * 0.7)} Q${f(-a + 3)} ${f(-b)} ${f(-a + u * 0.35)} ${f(-b)} L${f(a - u * 0.6)} ${f(-b)} Q${f(a - u * 0.15)} ${f(-b * 0.75)} ${f(a)} 0 Q${f(a - u * 0.15)} ${f(b * 0.75)} ${f(a - u * 0.6)} ${f(b)} L${f(-a + u * 0.35)} ${f(b)} Q${f(-a + 3)} ${f(b)} ${f(-a)} ${f(b * 0.7)} Z`;
  if (ghost) return pen(`<path d="${hull}" stroke-dasharray="5 4"/>`, 1.5, line, 'opacity=".75"') + `<path d="${hull}" fill="#f0dfb4" opacity=".22"/>`;
  const planks = [-0.45, 0, 0.45].map((k) => `M${f(-a + 5)} ${f(b * k)}H${f(a - u * (k ? 0.45 : 0.2))}`).join('');
  // Square sails bellying forward, one mast to each section that still has hers.
  const sails = Array.from({ length: n }, (_, i) => {
    if (marks[i]) return '';
    const x = (i + 0.5 - n / 2) * u - u * 0.16, s = u * (i === 0 || i === n - 1 ? 0.38 : 0.45);
    return `<path d="M${f(x)} ${f(-s)} Q${f(x + u * 0.66)} 0 ${f(x)} ${f(s)} Q${f(x + u * 0.06)} 0 ${f(x)} ${f(-s)}Z" fill="#f3e6c6"/><path d="M${f(x + u * 0.12)} ${f(-s * 0.55)} Q${f(x + u * 0.3)} 0 ${f(x + u * 0.12)} ${f(s * 0.55)}" stroke-width=".8"/><circle cx="${f(x)}" cy="0" r="1.8" fill="${INK}"/>`;
  }).join('');
  return `<path d="${hull}" transform="translate(3 5) scale(1.03 1.12)" fill="${DEEP}" opacity=".45" filter="url(#cvWash)"/>`
    + `<g filter="url(#cvPen)" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round" fill="none"><path d="M${f(a - 2)} 0H${f(a + u * 0.26)}" stroke-width="2.2"/><path d="${hull}" fill="#8a5a2c"/><path d="${hull}" fill="url(#cvHatch)" stroke="none" opacity=".3"/><path d="${planks}" stroke-width=".7" opacity=".7"/>${sails}</g>`
    + marks.map((m, i) => { const x = (i + 0.5 - n / 2) * u; return m === 'hit' ? at(x, 0, 0, fire(u)) : m === 'hole' ? at(x, 0, 0, leak(u)) : ''; }).join('');
}
const fire = (u: number) => { const k = u / 44; return `<g transform="scale(${f(k * 10) / 10})">${wash('<path d="M2 -14 C-14 -24 6 -32 -4 -46 C16 -42 20 -28 10 -14Z"/>', '#2b2118', 0.7)}
  <g filter="url(#cvPen)" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"><path d="M-10 9 C-17 -3 -6 -7 -7 -19 C1 -14 3 -9 4 -4 C7 -8 7 -11 6 -15 C15 -5 15 5 9 10 C4 14 -5 14 -10 9Z" fill="#c9451f"/><path d="M-5 9 C-8 2 -2 -1 -1 -7 C5 -1 7 5 4 10 C1 12 -3 12 -5 9Z" fill="#efb542" stroke="none"/></g></g>`; };
/** A holed section: dark water in the breach, and jets pouring from both her sides. */
const leak = (u: number) => { const k = u / 44, jet = (d: 1 | -1) => `<path d="M-6 ${9 * d} C-9 ${17 * d} -13 ${20 * d} -16 ${23 * d} M0 ${10 * d} C0 ${18 * d} -1 ${22 * d} 0 ${26 * d} M6 ${9 * d} C9 ${17 * d} 13 ${20 * d} 16 ${23 * d}"/>`;
  return `<g transform="scale(${f(k * 10) / 10})"><g filter="url(#cvPen)" stroke-linecap="round"><path d="M-9 -7 L-3 -10 L4 -8 L10 -9 L8 0 L11 7 L3 9 L-4 8 L-10 9 L-8 1Z" fill="${DEEP}" stroke="${INK}" stroke-width="1.3"/><g fill="none" stroke="#2c5f78" stroke-width="5">${jet(1)}${jet(-1)}</g><g fill="none" stroke="#e9f1ec" stroke-width="2.2">${jet(1)}${jet(-1)}</g><path d="M-5 1q2.500-3 5 0t5 0" fill="none" stroke="#dfeae6" stroke-width="1.5"/></g></g>`; };
/** A brush stroke ending in an arrowhead, along any path; `deg` is where it points at its end. */
const stroke = (d: string, x: number, y: number, deg: number, color: string, w = 5) => `<g filter="url(#cvPen)"><path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" opacity=".88"/>${at(x, y, deg, `<path d="M${w * 2.4} 0 L${-w * 0.9} ${-w * 1.7} L${-w * 0.2} 0 L${-w * 0.9} ${w * 1.7}Z" fill="${color}"/>`)}</g>`;
const cross = (x: number, y: number, s = 9) => `<g filter="url(#cvPen)"><path d="M${x - s} ${y - s}L${x + s} ${y + s}M${x + s} ${y - s}L${x - s} ${y + s}" stroke="${WAX}" stroke-width="5" stroke-linecap="round"/></g>`;
/** A blob of sealing wax with a figure pressed into it. */
const seal = (x: number, y: number, t: string, r = 15) => `<g filter="url(#cvPen)"><circle cx="${x + 1.5}" cy="${y + 2.5}" r="${r}" fill="#1a0f05" opacity=".4"/><circle cx="${x}" cy="${y}" r="${r}" fill="${WAX}" stroke="#5e130c" stroke-width="1.6"/><circle cx="${x}" cy="${y}" r="${r * 0.72}" fill="none" stroke="#d4695a" stroke-width="1.1"/></g><text x="${x}" y="${y + r * 0.38}" text-anchor="middle" font-size="${r * 1.15}" font-weight="700" font-family="var(--label), Georgia, serif" fill="#f7e6c2">${t}</text>`;
const whirl = (r: number, turns = 2.6) => { let d = ''; for (let a = 0; a <= turns * 6.283; a += 0.35) { const q = r * (1 - a / (turns * 6.9)); d += `${d ? 'L' : 'M'}${f(Math.cos(a) * q)} ${f(Math.sin(a) * q * 0.72)}`; } return `<path d="${d}"/>`; };

/* ---------- the pictures ---------- */
/** What a shot does: water, a hit, a hole, a loss. */
export function paintDamage() {
  const u = 48, cell = (cx: number, cy: number, n: number, inner: string) => sea(cx - 104, cy - 42, 208, 84, n) + grid(cx - u * 2, cy - u / 2, 4, 1, u) + inner;
  return cloth(560, 330, { en: 'What a shot can do: water, a hit, a hole, a sunken ship', es: 'Lo que puede hacer un disparo: agua, impacto, vía de agua, barco hundido' },
    cell(150, 68, 2, pen(`<circle cx="174" cy="68" r="17"/><circle cx="174" cy="68" r="9"/>`, 2.6) + pen('<path d="M174 64V40M168 62C166 52 162 48 158 46M180 62C182 52 186 48 190 46"/>', 3, '#eef3ea'))
    + words(150, 134, { en: 'A ring: only water', es: 'Un anillo: solo agua' })
    + cell(410, 68, 3, at(410 - u / 2, 68, 0, vessel(3, u, ['', 'hit'])))
    + words(410, 134, { en: 'Flames: a section hit', es: 'Llamas: sección tocada' })
    + cell(150, 212, 4, at(150 - u / 2, 212, 0, vessel(3, u, ['', 'hole'])))
    + words(150, 278, { en: 'Hit again there: she takes|water and slows', es: 'Otra vez ahí: vía de agua,|y va más lento' })
    + cell(410, 212, 5, pen(at(410, 212, 0, whirl(66)), 2, '#e9efe4', 'opacity=".8"') + at(410 - 10, 214, -13, vessel(3, u * 0.86, ['hole', '', 'hole']), 'opacity=".8"') + wash('<ellipse cx="376" cy="234" rx="48" ry="12"/>', SLATE, 0.8))
    + words(410, 278, { en: 'Two holes, or every section|hit: she goes down', es: 'Dos vías de agua, o todo|tocado: se va a pique' }, WAX));
}

/** What a ship at the helm can do. */
export function paintHelm() {
  const u = 36, box = (x: number, n: number, inner: string) => sea(x - 8, 26, u * 4 + 16, u * 4 + 16, n) + grid(x, 34, 4, 4, u) + inner, y = (r: number) => 34 + (r + 0.5) * u;
  const x1 = 28, x2 = 208, x3 = 388;
  return cloth(560, 258, { en: 'The helm: ahead and astern, a quarter turn, about', es: 'El timón: avanzar y ciar, virar un cuarto, virar en redondo' },
    box(x1, 6, at(x1 + u * 2, y(1), 0, vessel(2, u)) + stroke(`M${x1 + u * 3.1} ${y(1)}h16`, x1 + u * 3.55, y(1), 0, GREEN) + stroke(`M${x1 + u * 0.9} ${y(1)}h-14`, x1 + u * 0.45, y(1), 180, GOLD))
    + words(x1 + u * 2, 214, { en: 'Ahead, or a|square astern', es: 'Avanzar, o ciar|una casilla' }, INK, 'middle', 18)
    // A quarter turn to starboard about her middle section: the bow comes round to the south.
    + box(x2, 7, at(x2 + u * 1.5, y(1), 90, vessel(3, u, [], true)) + at(x2 + u * 1.5, y(1), 0, vessel(3, u)) + stroke(`M${x2 + u * 3.05} ${y(1) + 8} Q${x2 + u * 3} ${y(2.6)} ${x2 + u * 2.15} ${y(2.75)}`, x2 + u * 2.1, y(2.76), 172, GREEN))
    + words(x2 + u * 2, 214, { en: 'A quarter turn, to|port or starboard', es: 'Un cuarto, a babor|o a estribor' }, INK, 'middle', 18)
    + box(x3, 8, at(x3 + u * 2, y(2), 180, vessel(3, u)) + stroke(`M${x3 + u * 3.4} ${y(1.4)} C${x3 + u * 3.1} ${y(-0.1)} ${x3 + u * 0.9} ${y(-0.1)} ${x3 + u * 0.6} ${y(1.1)}`, x3 + u * 0.57, y(1.2), 100, GREEN))
    + words(x3 + u * 2, 214, { en: 'About: her bow|where her stern was', es: 'En redondo: la proa|donde iba la popa' }, INK, 'middle', 18));
}

/** The same wind on three courses. */
export function paintWind() {
  const u = 38, gx = 128, gy = 28;
  const gust = (y: number, k: number) => `<path d="M22 ${y} C44 ${y - 13} 60 ${y + 11} 84 ${y - 2} S104 ${y - 20} 92 ${y - 22} S80 ${y - 12} 88 ${y - 9}" stroke-width="${k}"/>`;
  const Y = (r: number) => gy + (r + 0.5) * u;
  return cloth(560, 322, { en: 'Sailing with, across and into the wind', es: 'Navegar a favor, de través y en contra del viento' },
    pen(gust(84, 3) + gust(122, 4) + gust(160, 3), 3, '#3f6673')
    + stroke('M30 194 h46', 82, 194, 0, '#3f6673', 6) + words(64, 228, { en: 'the wind', es: 'el viento' }, '#2c505c')
    + sea(gx - 8, gy - 8, u * 5 + 16, u * 7 + 16, 12) + grid(gx, gy, 5, 7, u)
    + at(gx + u * 1.5, Y(0), 0, vessel(3, u)) + stroke(`M${gx + u * 3.25} ${Y(0)}h${u}`, gx + u * 4.45, Y(0), 0, GREEN)
    + at(gx + u * 2.5, Y(3), 90, vessel(3, u)) + stroke(`M${gx + u * 2.5} ${Y(4.7)}v6`, gx + u * 2.5, Y(4.98), 90, INK)
    + at(gx + u * 3.5, Y(6), 180, vessel(3, u)) + cross(gx + u * 1.05, Y(6), 11)
    + words(336, Y(0) + 2, { en: 'With it:|one square more', es: 'A favor:|una casilla más' }, GREEN, 'start')
    + words(336, Y(3) + 2, { en: 'Across it: no change', es: 'De través: sin cambios' }, INK, 'start')
    + words(336, Y(6) - 8, { en: 'Into it: square sails|cannot make way', es: 'En contra: las velas|cuadradas no avanzan' }, WAX, 'start'));
}

/** What the spyglass and the Long Glass tell. */
export function paintGlass() {
  const u = 27, a = 42, b = 330, y0 = 30, cols = 7;
  const glass = (x: number, y: number, deg: number) => at(x, y, deg, `<g filter="url(#cvPen)" stroke="${INK}" stroke-width="1.4"><path d="M-46 -5 L-18 -6 V6 L-46 5Z" fill="#8a5f1f"/><path d="M-18 -8 L10 -9 V9 L-18 8Z" fill="${GOLD}"/><path d="M10 -11 L36 -13 V13 L10 11Z" fill="#d9a848"/><path d="M-44 2H34" stroke="url(#cvHatch)" stroke-width="5"/><ellipse cx="36" cy="0" rx="4" ry="13" fill="#bcd0cf"/></g>`);
  const light = (x: number, y: number, w: number) => wash(`<rect x="${x}" y="${y}" width="${w}" height="${w}"/>`, '#f6dc8c', 0.95) + pen(`<rect x="${x}" y="${y}" width="${w}" height="${w}"/>`, 3.2, GOLD);
  const X = (c: number, o: number) => o + (c + 0.5) * u, Y = (r: number) => y0 + (r + 0.5) * u;
  return cloth(560, 318, { en: 'The spyglass counts sections in a patch; the Long Glass shows them', es: 'El catalejo cuenta secciones en una zona; el anteojo las muestra' },
    // The spyglass: a number, and no notion of where. The hulls it counts are only guessed at.
    sea(a - 8, y0 - 8, cols * u + 16, cols * u + 16, 15) + light(a + u, y0 + u, u * 5) + grid(a, y0, cols, cols, u)
    + `<g opacity=".5">${at(X(2, a), Y(2), 0, vessel(3, u, [], true))}${at(X(5, a), Y(5) + u / 2, 90, vessel(2, u, [], true))}</g>`
    + seal(X(3, a), Y(3), '4', 17) + glass(a + 14, y0 + cols * u - 6, -45)
    + words(a + (cols * u) / 2, 256, { en: 'Spyglass: how many|sections, never where', es: 'Catalejo: cuántas secciones|hay, nunca dónde' })
    // The Long Glass: four squares as they truly are, and nothing outside them.
    + sea(b - 8, y0 - 8, cols * u + 16, cols * u + 16, 16) + light(b + u * 3, y0 + u * 2, u * 2) + grid(b, y0, cols, cols, u)
    + `<clipPath id="cvLook"><rect x="${b + u * 3}" y="${y0 + u * 2}" width="${u * 2}" height="${u * 2}"/></clipPath><g clip-path="url(#cvLook)">${at(X(4, b), Y(3), 0, vessel(3, u))}</g>`
    + glass(b + 28, y0 + cols * u - 18, -45)
    + words(b + (cols * u) / 2, 256, { en: 'Long Glass: four squares|as they truly are', es: 'Anteojo: cuatro casillas|tal como son' }));
}

/** The Kraken's patch: three squares now, three more on the next turn. */
export function paintKraken() {
  const u = 54, x0 = 50, y0 = 38, X = (c: number) => x0 + (c + 0.5) * u, Y = (r: number) => y0 + (r + 0.5) * u;
  // A tentacle out of the deep, curling over the square it lashes; suckers down its inner side.
  const arm = (x: number, y: number, s: 1 | -1, k = 1) => `<g transform="translate(${x} ${y}) scale(${s * k} ${k})"><ellipse cx="0" cy="18" rx="17" ry="6" fill="${DEEP}" opacity=".7"/><g filter="url(#cvPen)" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"><path d="M-11 19 C-15 -2 -10 -24 6 -29 C20 -32 26 -18 17 -13 C11 -10 7 -16 11 -19 C4 -20 -1 -12 1 0 C2 8 6 13 10 19 Q0 24 -11 19Z" fill="#7d3326"/><path d="M-11 19 C-15 -2 -10 -24 6 -29 C-3 -20 -7 -4 -4 20Z" fill="url(#cvHatch)" stroke="none" opacity=".55"/></g>${[[2, 10], [0, 3], [0, -5], [2, -12], [6, -18]].map(([a, b], i) => `<circle cx="${a}" cy="${b}" r="${f(2.6 - i * 0.25)}" fill="#e7bfa0" stroke="${INK}" stroke-width=".7"/>`).join('')}<path d="M-20 20q5-5 10 0t10 0t10 0t9 0" fill="none" stroke="#e9f1ec" stroke-width="2.2"/></g>`;
  return cloth(560, 262, { en: 'The Kraken strikes three squares now and three next turn', es: 'El Kraken golpea tres casillas ahora y tres el próximo turno' },
    sea(x0 - u * 0.5, y0 - 12, u * 4.6, u * 3 + 26, 19, 0.75) + wash(`<rect x="${x0}" y="${y0}" width="${u * 3}" height="${u * 3}"/>`, DEEP, 0.62)
    + grid(x0, y0, 4, 3, u) + pen(`<rect x="${x0}" y="${y0}" width="${u * 3}" height="${u * 3}"/>`, 3.4, WAX)
    + at(X(2), Y(1), 0, vessel(3, u, ['hit']))
    + arm(X(0), Y(0) + 2, 1) + arm(X(1), Y(1) + 2, 1) + arm(X(2), Y(2) + 2, -1)
    + [[2, 0], [0, 1], [1, 2]].map(([c, r]) => pen(`<circle cx="${X(c)}" cy="${Y(r)}" r="15" stroke-dasharray="6 5"/>`, 2.4, '#f0d9a0')).join('')
    + arm(318, 66, 1, 0.8) + words(346, 64, { en: 'three squares now', es: 'tres casillas ahora' }, INK, 'start')
    + pen('<circle cx="318" cy="117" r="13" stroke-dasharray="6 5"/>', 2.4, WAX) + words(346, 116, { en: 'three more on|their next turn', es: 'tres más en su|próximo turno' }, INK, 'start')
    + words(304, 182, { en: 'Any ship it finds is held:|she can neither sail nor turn', es: 'El barco que encuentra queda|preso: ni navega ni vira' }, WAX, 'start'));
}

/** The maelstrom closing on the chart. */
export function paintMaelstrom() {
  const u = 15, n = 16, x0 = 36, y0 = 32, s = n * u, r = dice(77), band = (k: number) => `M${x0 + k * u} ${y0 + k * u}h${s - 2 * k * u}v${s - 2 * k * u}h${-(s - 2 * k * u)}Z`;
  const swirls = Array.from({ length: 40 }, (_, i) => { const t = r(0, s - 24), e = i % 4, q = r(3, u - 3), [x, y] = e === 0 ? [t, q] : e === 1 ? [s - q, t] : e === 2 ? [t, s - q] : [q, t]; return at(x0 + x, y0 + y, e % 2 ? 90 : 0, '<path d="M0 0c6-6 14-4 12 1s-9 3-7-1"/>'); }).join('');
  return cloth(560, 304, { en: 'The maelstrom swallows the chart ring by ring', es: 'El Maelstrom se traga la carta anillo a anillo' },
    sea(x0 - 6, y0 - 6, s + 12, s + 12, 23) + grid(x0, y0, n, n, u, 0.35)
    + `<path d="${band(0)}${band(1)}" fill-rule="evenodd" fill="#142a35" opacity=".82" filter="url(#cvPen)"/>` + pen(swirls, 1.5, '#cfdfe0')
    + `<path d="${band(1)}${band(2)}" fill-rule="evenodd" fill="${WAX}" opacity=".34" filter="url(#cvPen)"/>`
    + pen(`<path d="${band(5)}" stroke-dasharray="7 5"/>`, 2.6, '#f3e2ae')
    // Caught in the first ring, she is carried in to open water on her own heading.
    + at(x0 + u * 0.5, y0 + u * 8.5, 90, vessel(3, u, [], true, '#f3e2ae')) + at(x0 + u * 1.5, y0 + u * 8.5, 90, vessel(3, u)) + stroke(`M${x0 - 14} ${y0 + u * 8.5}h14`, x0 + 6, y0 + u * 8.5, 0, GOLD, 4)
    + `<rect x="306" y="42" width="24" height="24" fill="#142a35" filter="url(#cvPen)"/>${pen(at(311, 55, 0, '<path d="M0 0c6-6 14-4 12 1s-9 3-7-1"/>'), 1.6, '#cfdfe0')}` + words(342, 50, { en: 'swallowed: ships are|driven in, unharmed', es: 'tragado: los barcos son|arrastrados sin daño' }, INK, 'start', 18)
    + `<rect x="306" y="124" width="24" height="24" fill="${WAX}" opacity=".5" filter="url(#cvPen)"/>` + words(342, 142, { en: 'the next ring to go', es: 'el próximo anillo' }, WAX, 'start', 18)
    + pen('<rect x="307" y="198" width="22" height="22" stroke-dasharray="6 4"/>', 2.6, '#7a5a1e') + words(342, 206, { en: 'the middle 6×6|is never taken', es: 'el centro de 6×6|nunca se pierde' }, INK, 'start', 18));
}
