// three.js view of the two sea charts. Ships are persistent objects that glide,
// ride the swell and sink; everything else is rebuilt from the public state.
import * as THREE from 'three';
import { Pub, SidePub, maelstromIn } from '../game/engine';
import { PAL } from '../ui/palette';
import { Kind, N, START_COLS, Ship, ShotOutcome, ZONE, headingOf, inBoard, shipCells } from '../game/rules';
import { Fx } from './fx';
import { Grip, Kraken } from './kraken';
import { Weather } from './weather';
import { Post } from './post';
import { Pixel } from './pixel';
import { HOLE_Y, REACH, breach, breachTime, foam } from './breach';
import { BLAST, SINK_KIND, loadSinkFx } from './sinkfx';
import { Sea, gale, galeAt, stepGale, waveH } from './sea';
import { Finale } from './finale';
import { ShipModel, buildShip, loadPropModels, loadShipModels, propModel, setShipTime } from './ships';

export type Side = 'own' | 'enemy';
export interface Cell { side: Side; x: number; y: number }
export interface Highlight extends Cell { color: number; opacity?: number }
export interface View { pub: Pub; me: 0 | 1; ships: Ship[];
  /** My own fog banks: only I know where they lie. */
  fogs?: { x: number; y: number }[]; selectedId?: number | null; invalid?: boolean; lifted?: boolean;
  /** Convoy only: whose chart carries the route, and whether to mark the merchantman's starting waters. */
  convoy?: { side: Side; zone: boolean };
  /** Rebuilding after a reload: show the present state without replaying how it came about. */
  quiet?: boolean;
  /** Blows still on their way: keys `side:x,y` whose marks and damage must not show yet. */
  hide?: Set<string>;
  /** Translucent previews of where a ship would lie after a turn. */
  ghosts?: Ghost[];
  /** My ships the maelstrom has ('drowned') or is about to have ('doomed'): their hulls pulse red or amber. */
  danger?: Record<number, 'drowned' | 'doomed'> }
export interface Ghost { kind: Kind; len: number; x: number; y: number; dir: 'h' | 'v'; rev: boolean; from: [number, number]; pivot: [number, number]; state: 'hot' | 'idle' | 'bad';
  /** Draw the translucent ship itself (only for the turn being pointed at), not just its arrow. */
  ship: boolean;
  /** Draw the arc and arrowhead of the bow's sweep (not for turning about, which only shows the ship). */
  arrow?: boolean }
export type Sound = 'cannon' | 'splash' | 'hit' | 'clang' | 'sink' | 'coin' | 'glass' | 'roar' | 'thunder' | 'gull' | 'treasure' | 'plunge' | 'whistle' | 'slam' | 'explosion' | 'mast' | 'steam' | 'bottleThrow' | 'bottleSplash'
  | 'strike' | 'salvo' | 'greatblast' | 'fuse' | 'cataclysm' | 'gulp' | 'deep' | 'geyser' | 'hush' | 'crush' | 'grasp' | 'rend' | 'maw';

// Red and amber follow the colour-blind setting (src/ui/palette.ts).
const C = { ink: 0x0d0b08, get amber() { return PAL.amber; }, parch: 0xe8d5a3, brass: 0xb08d3c, get wax() { return PAL.wax; } };
/** The page's edges that lie under the table's controls, in CSS pixels. */
export interface Insets { left: number; right: number; top: number; bottom: number }
export type Quality = 'auto' | 'high' | 'low';
/** World position of each chart's (0,0) corner. Stacked on tall screens, side by side on wide ones; worked out
 *  again whenever the charts change size (Blitz plays on smaller ones). */
let HALF = N / 2;
let STACKED: Record<Side, { x: number; z: number }> = { enemy: { x: 0, z: 0 }, own: { x: 0, z: 0 } }, ABREAST = STACKED, APART = STACKED;
function layOut() {
  HALF = N / 2;
  STACKED = { enemy: { x: -HALF, z: -(N + 0.5) }, own: { x: -HALF, z: 0.5 } };
  ABREAST = { own: { x: -(N + 0.75), z: -HALF }, enemy: { x: 0.75, z: -HALF } };
  // One chart at a time (the phone's table): far enough apart that the other never shows.
  APART = { enemy: { x: -HALF, z: -(N + 3) }, own: { x: -HALF, z: 3 } };
}
layOut();
let origin = STACKED;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function cellCenter(c: Cell): THREE.Vector3 {
  return new THREE.Vector3(origin[c.side].x + c.x + 0.5, 0, origin[c.side].z + c.y + 0.5);
}

function sprite(draw: (g: CanvasRenderingContext2D) => void): THREE.Texture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const labels = new Map<string, THREE.MeshBasicMaterial>();
const labelGeo = new THREE.PlaneGeometry(0.92, 0.92);
labelGeo.rotateX(-Math.PI / 2);
/** A numbered disc lying flat on the chart, drawn beneath every other mark. */
function label(text: string, color: string): THREE.Mesh {
  let m = labels.get(text + color);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: sprite((g) => {
      g.fillStyle = '#0d0b08'; g.beginPath(); g.arc(64, 64, 50, 0, 7); g.fill();
      g.strokeStyle = color; g.lineWidth = 6; g.stroke();
      g.fillStyle = color; g.font = '700 56px Cinzel, Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, 64, 68);
    }) });
    labels.set(text + color, m);
  }
  const s = new THREE.Mesh(labelGeo, m);
  s.renderOrder = -1;
  return s;
}
/** Text laid flat along a chart edge, reading upwards. */
function banner(text: string, color: string): THREE.Texture {
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 1024;
  const g = cv.getContext('2d')!;
  g.translate(32, 512); g.rotate(-Math.PI / 2);
  g.fillStyle = color; g.font = '700 34px Cinzel, Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text.split('').join('\u2009'), 0, 2);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const BANNERS = { colony: banner('THE COLONY', '#0d0b08'), home: banner('HOME PORT', '#0d0b08') };
const puffTex = sprite((g) => {
  const r = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  r.addColorStop(0, 'rgba(232,222,196,.95)'); r.addColorStop(0.55, 'rgba(214,204,178,.5)'); r.addColorStop(1, 'rgba(214,204,178,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
});

const G = {
  glow: new THREE.PlaneGeometry(1.3, 1.3), disc: new THREE.CircleGeometry(0.3, 20), ring: new THREE.RingGeometry(0.22, 0.3, 24), ring2: new THREE.RingGeometry(0.08, 0.13, 16),
  flame: new THREE.ConeGeometry(0.13, 0.5, 8), cell: new THREE.PlaneGeometry(0.94, 0.94),
  plank: new THREE.BoxGeometry(0.34, 0.04, 0.08), crate: new THREE.BoxGeometry(0.24, 0.2, 0.24), barrel: new THREE.CylinderGeometry(0.1, 0.1, 0.24, 10), spar: new THREE.CylinderGeometry(0.035, 0.045, 1.1, 6), ball: new THREE.SphereGeometry(0.16, 12, 8),
  chest: new THREE.BoxGeometry(0.5, 0.3, 0.36), lid: new THREE.BoxGeometry(0.54, 0.1, 0.4),
  torus: new THREE.TorusGeometry(0.4, 0.05, 6, 20), seal: new THREE.CylinderGeometry(0.3, 0.3, 0.09, 20), sealRim: new THREE.TorusGeometry(0.3, 0.035, 6, 24), eye: new THREE.RingGeometry(0.32, 0.42, 4),
  zone: new THREE.EdgesGeometry(new THREE.PlaneGeometry(2 * ZONE + 1, 2 * ZONE + 1)), beam: new THREE.PlaneGeometry(0.5, 2 * ZONE + 1),
};
for (const k of ['disc', 'ring', 'ring2', 'cell', 'zone', 'eye', 'torus', 'beam'] as const) G[k].rotateX(-Math.PI / 2);
const M = {
  flame: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.5, 0.35) }), gold: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.15, 0.72, 0.16) }),
  chest: new THREE.MeshLambertMaterial({ color: 0x7a5a1e }), debris: new THREE.MeshLambertMaterial({ color: 0x2a2116 }), ball: new THREE.MeshLambertMaterial({ color: 0x15110b }),
  chestDim: new THREE.MeshLambertMaterial({ color: 0x5a4a2a, transparent: true, opacity: 0.6 }), goldDim: new THREE.MeshBasicMaterial({ color: 0x8a6f2c, transparent: true, opacity: 0.6 }),
  sealDim: new THREE.MeshBasicMaterial({ color: 0x6b2a1c, transparent: true, opacity: 0.6 }),
  mast: new THREE.MeshLambertMaterial({ color: 0x4a3220 }), crate: new THREE.MeshLambertMaterial({ color: 0x8a6a3a }), chain: new THREE.MeshLambertMaterial({ color: C.wax }), seal: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 0.13, 0.06) }), line: new THREE.LineBasicMaterial({ color: C.ink }),
  lineAmber: new THREE.LineBasicMaterial({ color: C.amber }), lineWax: new THREE.LineBasicMaterial({ color: C.wax }),
};

// How each class goes down and how the blast looks live in ./sinkfx (tuned on the admin page's explosion bench).
const SINKING = SINK_KIND;

/** The great ends of an enemy ship: broken in two, thrown up by the sea, a train of powder. */
type End = 'split' | 'thrown' | 'powder';
const ENDS: End[] = ['split', 'thrown', 'powder'];

interface ShipObj {
  root: THREE.Group; tilt: THREE.Group; model: ShipModel; decor: THREE.Group; decorKey: string;
  kind: Kind; len: number; side: Side; pos: THREE.Vector3; yaw: number; phase: number;
  state: 'afloat' | 'sinking' | 'wreck'; sink: number; sinkAt?: number;
  /** Being revealed by the ball now flying at her (she fades in from nothing as it comes). */
  revealing?: boolean;
  /** Her bow half, once she breaks in two (`tilt` then keeps the stern half). */
  half?: { tilt: THREE.Group; model: ShipModel };
  /** Which of the great ends is hers. */
  end?: End;
  /** Thrown into the air: the moment she left the water, and how far the story has got (1 burst, 2 fallen back). */
  flight?: { t0: number; step: number };
  /** In the Kraken's arms: since when (the real clock), where she lay and where she is hauled to, and whether she has broken. */
  abyss?: { t0: number; from: THREE.Vector3; to: THREE.Vector3; broken: boolean };
  /** The fire inside her, about to reach the magazine: 0 to 1. */
  charge?: number;
  /** Her sinking was started by the blow itself (sinkNow): the redraw that follows leaves her alone. */
  handled?: boolean; list?: number; trim?: number; lift: number; fires: THREE.Vector3[]; /** Holed sections: where the stream from each meets the sea, and which side it is on. */ leaks: { at: THREE.Vector3; out: number; since: number; foam: THREE.Mesh }[]; cells: [number, number][]; fresh: boolean;
  /** Smoothed speed over the water, for the wake. */
  way?: number;
  /** A turn under way: she swings round the square she turns about (`at`), from `from` (position and yaw) by `by`. */
  /** The maelstrom threatens her: her hull pulses red ('drowned') or amber ('doomed'). */
  danger?: 'drowned' | 'doomed';
  arc?: { at: THREE.Vector3; from: THREE.Vector3; yaw0: number; by: number; t0: number; dur: number };
  /** The deck gun is being laid on a target: leave it be. */
  laying?: boolean;
  /** Seen only through the Long Glass: drawn inside its patch and nowhere else. */
  peek?: boolean;
  /** Where the hull meets the water, in the ship's own frame: centre along her length, half length, half beam. */
  foot?: { cx: number; cz: number; half: number; beam: number };
}

/* ---------- message in a bottle ---------- */
function bottleModel(): THREE.Group {
  const g = new THREE.Group();
  const glass = new THREE.MeshStandardMaterial({ color: 0x5f7a4a, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.55 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.52, 16), glass);
  const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), glass);
  shoulder.position.y = 0.26;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.2, 12), glass);
  neck.position.y = 0.44;
  const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.046, 0.09, 10), new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: 0.9 }));
  cork.position.y = 0.56;
  const wax = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8e2412, roughness: 0.5 }));
  wax.position.y = 0.6;
  // The rolled letter inside, tied with a thread.
  const scroll = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.42, 12), new THREE.MeshStandardMaterial({ color: 0xe8d5a3, roughness: 0.9 }));
  const tie = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.008, 6, 16), new THREE.MeshStandardMaterial({ color: 0x8c2f1b }));
  tie.rotation.x = Math.PI / 2;
  const inner = new THREE.Group();
  inner.add(body, shoulder, neck, cork, wax, scroll, tie);
  inner.rotation.z = Math.PI / 2; // lying on its side in the water
  for (const m of [body, cork, wax, scroll]) m.castShadow = true;
  g.add(inner);
  g.scale.setScalar(1.365);
  return g;
}

/* ---------- scan buoy ---------- */
const buoyMats = { red: new THREE.MeshStandardMaterial({ color: 0x9a2a17, roughness: 0.6 }), white: new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.6 }), iron: new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: 0.5, metalness: 0.4 }) };
const buoyGeo = { body: new THREE.CylinderGeometry(0.13, 0.2, 0.26, 14), band: new THREE.CylinderGeometry(0.135, 0.15, 0.08, 14), top: new THREE.ConeGeometry(0.1, 0.18, 12), pole: new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6) };
/** A little red-and-white buoy carrying the spyglass's number on a flag that always faces the captain. */
function buoy(text: string): THREE.Group {
  const g = new THREE.Group(), inner = new THREE.Group();
  const body = new THREE.Mesh(buoyGeo.body, buoyMats.red); body.position.y = 0.13;
  const band = new THREE.Mesh(buoyGeo.band, buoyMats.white); band.position.y = 0.2;
  const top = new THREE.Mesh(buoyGeo.top, buoyMats.red); top.position.y = 0.35;
  const pole = new THREE.Mesh(buoyGeo.pole, buoyMats.iron); pole.position.y = 0.55;
  for (const m of [body, band, top]) m.castShadow = true;
  const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: (label(text, '#d9a441').material as THREE.MeshBasicMaterial).map, depthWrite: false }));
  sign.scale.setScalar(0.62); sign.position.y = 0.95;
  inner.add(body, band, top, pole, sign);
  g.add(inner);
  g.userData.inner = inner; g.userData.spin = 0;
  return g;
}

/* ---------- treasure ---------- */
const glowTex = sprite((g) => {
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.4, 'rgba(255,255,255,.35)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
});
/** The face of a covenant seal: red wax pressed with the kraken's mark. */
const sealFace = (() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d')!;
  const wax = g.createRadialGradient(100, 90, 10, 128, 128, 128);
  wax.addColorStop(0, '#d0573c'); wax.addColorStop(0.6, '#9a2a17'); wax.addColorStop(1, '#5a140a');
  g.fillStyle = wax; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(40,6,2,.55)'; g.lineWidth = 7; g.beginPath(); g.arc(128, 128, 92, 0, 7); g.stroke();
  g.strokeStyle = 'rgba(255,170,140,.35)'; g.lineWidth = 3; g.beginPath(); g.arc(126, 125, 92, 3.6, 5.6); g.stroke();
  // The mark: a kraken's head with curling arms, pressed in (dark) and catching light on its upper edge.
  const mark = (dx: number, dy: number, col: string) => {
    g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 9; g.lineCap = 'round';
    g.beginPath(); g.ellipse(128 + dx, 104 + dy, 26, 30, 0, 0, 7); g.fill();
    for (const s of [-1, 1]) for (const k of [0, 1]) {
      g.beginPath(); g.moveTo(128 + dx + s * (8 + k * 12), 128 + dy);
      g.quadraticCurveTo(128 + dx + s * (18 + k * 26), 170 + dy, 128 + dx + s * (44 + k * 6), 160 + dy - k * 22);
      g.quadraticCurveTo(128 + dx + s * (52 + k * 4), 150 + dy - k * 22, 128 + dx + s * (42 + k * 4), 144 + dy - k * 22);
      g.stroke();
    }
  };
  mark(-2, -2, 'rgba(255,160,130,.45)'); mark(2, 2, 'rgba(45,6,2,.75)'); mark(0, 0, '#86200f');
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const TM = {
  wood: new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.85 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x3a2412, roughness: 0.9 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.75, roughness: 0.35 }),
  coin: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.25, 0.82, 0.22) }),
  wax: new THREE.MeshStandardMaterial({ color: 0x8e2412, roughness: 0.55 }),
  face: new THREE.MeshStandardMaterial({ map: sealFace, roughness: 0.5 }),
};
const TG = {
  body: new THREE.BoxGeometry(0.46, 0.24, 0.3),
  groove: new THREE.BoxGeometry(0.462, 0.012, 0.302),
  strap: new THREE.BoxGeometry(0.035, 0.25, 0.31),
  lid: new THREE.CylinderGeometry(0.15, 0.15, 0.46, 16, 1, false, 0, Math.PI),
  lidStrap: new THREE.CylinderGeometry(0.158, 0.158, 0.035, 16, 1, false, 0, Math.PI),
  lock: new THREE.BoxGeometry(0.06, 0.07, 0.02),
  hoard: new THREE.SphereGeometry(0.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2),
  coin: new THREE.CylinderGeometry(0.045, 0.045, 0.012, 12),
  seal: new THREE.CylinderGeometry(0.27, 0.29, 0.07, 32),
  sealRim: new THREE.TorusGeometry(0.29, 0.025, 6, 32),
  ribbon: new THREE.BoxGeometry(0.07, 0.2, 0.012),
};
const protos = new Map<string, THREE.Group>();
/** A treasure chest spilling gold, or a covenant seal; the enemy's are faded. Built once, then cloned. */
function treasureModel(kind: 'gold' | 'seal', faded: boolean): THREE.Group {
  // The Meshy models, once loaded: the chest a little over half a square across, the seal standing
  // on its ribbons and leaning back so its kraken looks up at the captain.
  const prop = propModel(kind, faded);
  if (prop) {
    const g = new THREE.Group();
    if (kind === 'gold') { prop.scale.setScalar(0.56); prop.position.y = -0.02; }
    else { prop.scale.setScalar(0.66); prop.rotation.x = -0.95; prop.position.set(0, 0.03, 0.16); }
    g.add(prop);
    return g;
  }
  const key = kind + (faded ? ':dim' : '');
  let proto = protos.get(key);
  if (!proto) {
    proto = new THREE.Group();
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; proto!.add(m); return m;
    };
    if (kind === 'gold') {
      add(TG.body, TM.wood, 0, 0.12, 0);
      add(TG.groove, TM.dark, 0, 0.08, 0); add(TG.groove, TM.dark, 0, 0.16, 0);
      for (const x of [-0.15, 0.15]) add(TG.strap, TM.brass, x, 0.12, 0);
      // The lid stands open on its hinge at the back, showing the hoard.
      const lid = new THREE.Group(); lid.position.set(0, 0.24, -0.15); lid.rotation.x = -1.15; proto.add(lid);
      for (const [geo, mat, x] of [[TG.lid, TM.wood, 0], [TG.lidStrap, TM.brass, -0.15], [TG.lidStrap, TM.brass, 0.15]] as const) {
        const m = new THREE.Mesh(geo, mat); m.rotation.z = Math.PI / 2; m.rotation.y = Math.PI / 2; m.position.set(x, 0, 0.15); m.castShadow = true; lid.add(m);
      }
      add(TG.lock, TM.brass, 0, 0.2, 0.16);
      add(TG.hoard, TM.coin, 0, 0.22, 0.02).scale.set(1, 0.35, 0.68);
      for (const [x, z, r] of [[0.28, 0.12, 0.4], [-0.3, 0.06, -0.3], [0.2, 0.24, 1.1], [-0.12, 0.25, 0.2]]) {
        const c = add(TG.coin, TM.coin, x, 0.01, z); c.rotation.set(r * 0.4, r, r * 0.3);
      }
    } else {
      // The seal stands tilted to the light on a short ribbon, like one cut from a covenant.
      const disc = add(TG.seal, [TM.wax, TM.face, TM.wax], 0, 0.34, 0); disc.rotation.x = Math.PI / 2 - 0.55;
      const rim = add(TG.sealRim, TM.brass, 0, 0.34, 0); rim.rotation.x = -0.55;
      for (const s of [-1, 1]) { const r = add(TG.ribbon, TM.wax, s * 0.08, 0.1, 0.06); r.rotation.z = s * 0.35; }
    }
    if (faded) proto.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.material = (Array.isArray(m.material) ? m.material : [m.material]).map((x) => { const c = x.clone(); c.transparent = true; c.opacity = 0.55; return c; }) as THREE.Material[];
    });
    protos.set(key, proto);
  }
  return proto.clone();
}

export class SeaScene {
  /** Set by the controller to play sounds in step with the effects. */
  sound: (s: Sound) => void = () => {};
  /** Set by the controller: heavy rain on or off while a storm is over the charts. */
  rain: (on: boolean) => void = () => {};
  /** Set by the controller: the sea and the ship's timbers under the whole battle. */
  ambience: (on: boolean) => void = () => {};
  private nextGull = 8;
  /** Messages in bottles crossing between the charts; `stay` ones bob where they land until read. */
  private bottles: { g: THREE.Group; from: THREE.Vector3; to: THREE.Vector3; t0: number; dur: number; peak: number; yaw: number; spin: number; stay: boolean; landed?: number; fade?: number; done?: () => void }[] = [];
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
  private marks = new THREE.Group();
  private shipsGroup = new THREE.Group();
  private misc = new THREE.Group();
  private hl = new THREE.Group();
  private ghosts = new THREE.Group();
  private ghostKey = '';
  private pan: THREE.Vector3 | null = null;
  private fx = new Fx();
  private kraken = new Kraken();
  private weather = new Weather();
  private stormy = false;
  private nextBolt = 3;
  private post: Post | null = null;
  private seas: Record<Side, Sea>;
  private shadowPlanes = [] as THREE.Mesh[];
  private sun = new THREE.DirectionalLight(0xffe2a8, 1.7);
  private hemi = new THREE.HemisphereLight(0xfff1cf, 0x2a2116, 2.0);
  private ships = new Map<string, ShipObj>();
  private flames: THREE.Object3D[] = [];
  private embers: THREE.Vector3[] = [];
  private puffs: { s: THREE.Sprite; base: THREE.Vector3; ph: number; dz?: number }[] = [];
  private glints: THREE.Object3D[] = [];
  private ray = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private baseDist = 40;
  private zoom = 1;
  private target = new THREE.Vector3();
  private dir = new THREE.Vector3(0, 1, 0.95).normalize();
  private camPos = new THREE.Vector3();
  private shakeAmt = 0;
  /** The camera's close look at an enemy ship going down: it moves in, holds, and goes back to where the player had
   *  it. Meanwhile the wheel and the drag do nothing. */
  private cine: { from: THREE.Vector3; fromZoom: number; at: THREE.Vector3; zoom: number; t0: number; inDur: number; hold: number; outDur: number; done: () => void } | null = null;
  /** A ship's magazine going up: the smoke that hangs after, the wreckage in the air. */
  private blasts: { at: THREE.Vector3; side: Side; t: number; k: number }[] = [];
  private flotsam: { m: THREE.Mesh; t: number; ph: number; v: THREE.Vector3 }[] = [];
  private chunks: { m: THREE.Mesh; v: THREE.Vector3; spin: THREE.Vector3; t: number; landed: number; burn: boolean; mast: boolean }[] = [];
  /** A beat where everything nearly stops (seconds of real time left), and a warm flash over the whole picture. */
  private hitStop = 0;
  /** What is still to happen as an enemy ship is lost, at moments of the real clock, so sight and sound agree. */
  private beats: { at: number; run: () => void }[] = [];
  private finale = new Finale();
  private lastEnd: End | null = null;
  /** Ships the Kraken is taking, one after the other. */
  private feast: Promise<void> = Promise.resolve();
  private feasting = 0;
  /** Time runs slower than the clock (1 = as usual). */
  private tempo = 1;
  private flashAmt = 0;
  private extent = { x: HALF, z: N };
  /** The phone's table shows one chart at a time (null: both), fitted into the part of the page left free. */
  private solo: Side | null = null;
  private free: (() => Insets) | null = null;
  /** How wide a square is on the page, in CSS pixels, with the camera drawn all the way out. */
  private cellPx = 24;
  /** The camera gliding from one chart to the other, or in on a square. */
  private glide: { from: THREE.Vector3; to: THREE.Vector3; fz: number; tz: number; t0: number; ms: number; done: () => void } | null = null;
  private last: View | null = null;
  private quality: 'high' | 'low';
  /** What the player chose: 'auto' lowers the quality by itself on slow machines. */
  private qualityPref: Quality = 'auto';
  private paperShadows: THREE.Mesh[] = [];
  /** The size the charts were built for. */
  private boardN = N;
  private frames = 0; private slow = 0; private laid = false;
  private time = 0;

  /* ---------- the phone: only what is seen, no oftener than needed ---------- */
  /** What 'auto' gives up, step by step, when the phone cannot hold 30 pictures a second: sharpness first, then the
   *  shadows. The step reached is kept, so the next battle starts where this one settled. */
  private static STEPS: [ratio: number, shadows: boolean][] = [[2, true], [1.6, true], [1.6, false], [1.3, false], [1, false]];
  private step = 0;
  private late = 0; private drawn = 0; private since = 0; private lastDraw = 0; private stirred = 0;
  /** Something covers the whole scene (the port, a book open over it): nothing is drawn until it goes. */
  covered: () => boolean = () => false;
  /** True when this turn of the screen is to be drawn: 60 a second under a finger or a moving camera, 30 while the
   *  sea just rolls, 20 when nobody has touched it for a while. */
  private due(now: number): boolean {
    if (this.toWarm) return true;
    if (this.covered()) return false;
    const lively = this.quality === 'high' && (now - this.stirred < 400 || !!this.glide || !!this.cine);
    const idle = now - this.stirred > 25_000 && !this.glide && !this.cine && !this.beats.length && !this.finale.active;
    return now - this.lastDraw >= 1000 / (lively ? 60 : idle ? 20 : 30) - 4;
  }
  /** Keep count of the pictures that came late, and give something up when most of them do. */
  private pace(now: number) {
    const gap = now - this.lastDraw; this.lastDraw = now;
    if (this.qualityPref !== 'auto' || this.step >= SeaScene.STEPS.length - 1) return;
    if (gap > 600 || !this.drawn) { this.drawn = 1; this.late = 0; this.since = now; return; } // back from a pause
    if (now - this.stirred > 24_000) return; // slow on purpose
    this.drawn++; if (gap > 42) this.late++;
    // Two seconds are enough to tell; one that crawls goes down two steps at once.
    const took = now - this.since;
    if (took < 2000 || this.drawn < 8) return;
    if (this.late > this.drawn / 2) { this.stepTo(this.step + (took / this.drawn > 90 ? 2 : 1)); try { localStorage.setItem('tsc:step', String(this.step)); } catch { /* storage unavailable */ } }
    this.drawn = this.late = 0;
  }
  private stepTo(n: number) {
    const was = this.shadows();
    this.step = Math.max(0, Math.min(SeaScene.STEPS.length - 1, n));
    this.quality = this.qualityPref === 'low' || (this.qualityPref === 'auto' && this.step === SeaScene.STEPS.length - 1) ? 'low' : 'high';
    this.drawn = this.late = 0;
    const on = this.shadows();
    this.sharpness();
    if (on !== was) {
      this.renderer.shadowMap.enabled = this.sun.castShadow = on;
      this.refreshMaterials(); this.toWarm = true;
    }
    this.resize();
  }
  private shadows() { return this.phone ? this.quality === 'high' && (this.qualityPref === 'high' || SeaScene.STEPS[this.step][1]) : this.quality === 'high'; }
  /** The chart out of view, and what blows over it, are left out; the sun's shadows follow the chart in view. */
  private onlySeen() {
    if (!this.solo) return;
    const far = HALF * this.zoom + 1.5;
    (['enemy', 'own'] as Side[]).forEach((side, i) => {
      const seen = Math.abs(origin[side].z + HALF - this.target.z) < HALF + far;
      this.seas[side].mesh.visible = this.paperShadows[i].visible = seen;
      this.shadowPlanes[i].visible = seen && this.shadows();
      this.weather.show(side, seen);
    });
    const at = this.home();
    if (!this.sun.target.position.equals(at)) { this.sun.target.position.copy(at); this.sun.position.set(at.x - 9, 16, at.z + 8); this.sun.target.updateMatrixWorld(); }
    // Shadows move slowly: every other picture is enough.
    if ((this.odd = !this.odd)) this.renderer.shadowMap.needsUpdate = true;
  }
  private odd = false;
  /** How far the sun's shadows are worked out: over both charts, or the only one in view. */
  private sunReach() {
    const sc = this.sun.shadow.camera, r = this.phone && !this.pair ? HALF + 4 : N + 3;
    sc.left = sc.bottom = -r; sc.right = sc.top = r; sc.updateProjectionMatrix();
  }

  constructor(private canvas: HTMLCanvasElement, private phone = false) {
    const forced = new URLSearchParams(location.search).get('q') as Quality | null;
    let stored: string | null = null;
    try { stored = localStorage.getItem('tsc:quality'); } catch { /* storage unavailable */ }
    this.qualityPref = forced ?? (stored === 'high' || stored === 'low' ? stored : 'auto');
    this.quality = this.qualityPref === 'low' ? 'low' : 'high';
    if (phone && this.qualityPref === 'auto') {
      // Never from the very bottom: a phone that was only hot last time gets another chance.
      try { this.step = Math.max(0, Math.min(SeaScene.STEPS.length - 2, Number(localStorage.getItem('tsc:step')) || 0)); } catch { /* storage unavailable */ }
    }
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: phone ? 'default' : 'high-performance' });
    this.sharpness();
    this.renderer.shadowMap.enabled = this.shadows();
    if (phone) this.renderer.shadowMap.autoUpdate = false;
    this.scene.background = new THREE.Color(C.ink);
    this.scene.add(this.hemi);
    this.sun.position.set(-9, 16, 8);
    this.sun.castShadow = this.shadows();
    this.sun.shadow.mapSize.setScalar(phone ? 1024 : 2048);
    const sc = this.sun.shadow.camera;
    sc.near = 1; sc.far = 60; this.sunReach();
    this.sun.shadow.bias = -0.002;
    this.scene.add(this.sun, this.sun.target);
    this.scene.add(this.chartTable());
    this.seas = { enemy: new Sea(true), own: new Sea(false) };
    for (const side of ['enemy', 'own'] as Side[]) {
      this.scene.add(this.seas[side].mesh);
      // The chart is drawn by its own shader, so a separate plane catches the ships' shadows.
      const shGeo = new THREE.PlaneGeometry(N, N, 32, 32);
      shGeo.rotateX(-Math.PI / 2);
      const sh = new THREE.Mesh(shGeo, new THREE.ShadowMaterial({ opacity: 0.32 }));
      sh.receiveShadow = true; sh.userData.lift = 0.03;
      sh.visible = this.shadows();
      this.shadowPlanes.push(sh);
      this.scene.add(sh);
    }
    this.scene.add(this.marks, this.shipsGroup, this.misc, this.hl, this.fx.group, this.kraken.group, this.weather.group, this.finale.group);
    // The phone goes without the last passes (glow, soft focus, print): they cost more than all the rest together.
    if (this.quality === 'high' && !phone) this.post = new Post(this.renderer, this.scene, this.camera);
    void loadSinkFx();
    try { if (localStorage.getItem('tsc:style') === 'pixel') this.pixel = new Pixel(this.renderer, this.scene, this.camera); } catch { /* storage unavailable */ }
    addEventListener('resize', () => this.resize());
    if (phone) for (const ev of ['pointerdown', 'pointermove'] as const) addEventListener(ev, () => { this.stirred = performance.now(); }, { passive: true });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (!this.cine) this.wheel(e); }, { passive: false });
    // Hold the middle button and drag to slide the charts under the camera.
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 1) return;
      e.preventDefault();
      if (this.cine) return;
      this.pan = this.ground(e);
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.pan) return;
      const g = this.ground(e);
      if (!g) return;
      this.slide(this.pan.clone().sub(g));
    });
    const drop = (e: PointerEvent) => { if (this.pan) { this.pan = null; canvas.style.cursor = ''; canvas.releasePointerCapture(e.pointerId); } };
    canvas.addEventListener('pointerup', drop);
    canvas.addEventListener('pointercancel', drop);
    // Two fingers: spread to draw nearer, slide to move the charts. The tap that may follow is not a shot.
    const fingers = new Map<number, { clientX: number; clientY: number }>();
    let spread = 0;
    const between = () => { const [a, b] = [...fingers.values()]; return { mid: { clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 }, d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) }; };
    let grip: THREE.Vector3 | null = null;
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' || this.cine) return;
      if (e.isPrimary) { fingers.clear(); this.pinched = false; }
      fingers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
      if (fingers.size === 2) { this.pinched = true; const b = between(); spread = b.d; grip = this.ground(b.mid); }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
      if (fingers.size !== 2 || !grip || this.cine) return;
      const b = between();
      this.zoom = Math.min(1, Math.max(0.25, this.zoom * spread / Math.max(20, b.d))); spread = b.d;
      if (this.zoom >= 1) this.target.copy(this.home());
      this.place();
      const g = this.zoom < 1 ? this.ground(b.mid) : null;
      if (g) this.slide(grip.clone().sub(g));
    });
    for (const ev of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(ev, (e) => { fingers.delete(e.pointerId); if (fingers.size < 2) grip = null; });
    canvas.addEventListener('click', (e) => { if (this.pinched) { this.pinched = false; e.stopImmediatePropagation(); } }, true);
    canvas.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });
    this.scene.add(this.ghosts);
    this.resize();
    const props = loadPropModels().then((n) => { if (n && this.last) this.sync(this.last); });
    const hulls = loadShipModels().then((n) => { if (n) { for (const o of this.ships.values()) this.shipsGroup.remove(o.root); this.ships.clear(); if (this.last) this.sync(this.last); } });
    void Promise.allSettled([props, hulls]).then(() => { this.toWarm = true; });
    let prev = performance.now();
    const loop = () => {
      const now = performance.now();
      if (phone) {
        if (!this.due(now)) { if (this.covered()) prev = now; requestAnimationFrame(loop); return; }
        this.pace(now);
      }
      const real = Math.min(0.05, (now - prev) / 1000);
      // The hit-stop: for a moment after a great blast the world almost holds its breath.
      const dt = this.hitStop > 0 ? real * 0.06 : real * this.tempo;
      this.hitStop = Math.max(0, this.hitStop - real);
      prev = now;
      this.time += dt;
      while (this.beats.length && this.beats[0].at <= now) this.beats.shift()!.run();
      // The fire itself is never held back as much as the rest: it must be there with the flash and the bang.
      this.finale.update(Math.max(dt, real * 0.6), real, this.fx.wind, this.time);
      this.fx.over(this.finale.active);
      this.frame(dt, this.time);
      // Drop the expensive passes on machines that cannot keep up (unless a quality was forced).
      if (!phone && this.qualityPref === 'auto' && this.quality === 'high' && this.frames++ > 20 && this.frames < 140) {
        if (dt > 0.036) this.slow++;
        if (this.frames === 139 && this.slow > 70) this.lower();
      }
      requestAnimationFrame(loop);
    };
    loop();
  }

  /** Old sailcloth spread over the table: woven canvas in stitched panels, drawn once on a canvas and tiled. */
  private sailcloth(): THREE.CanvasTexture {
    const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S;
    const g = cv.getContext('2d')!;
    g.fillStyle = '#a39680'; g.fillRect(0, 0, S, S);
    // Weave: fine warp and weft threads of slightly varying shade.
    for (let i = 0; i < S; i += 2) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,240,210' : '60,45,25'},${0.04 + Math.random() * 0.05})`; g.fillRect(i, 0, 1, S);
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,240,210' : '60,45,25'},${0.04 + Math.random() * 0.05})`; g.fillRect(0, i, S, 1);
    }
    // Weathering: soft blotches of grime and sun-bleaching.
    for (let i = 0; i < 26; i++) {
      const x = Math.random() * S, y = Math.random() * S, r = 20 + Math.random() * 70;
      for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {
        const rg = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        rg.addColorStop(0, Math.random() < 0.6 ? 'rgba(70,50,25,.13)' : 'rgba(255,245,220,.1)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = rg; g.fillRect(x + ox - r, y + oy - r, 2 * r, 2 * r);
      }
    }
    // Two panels per tile, joined by a lapped seam with a double row of stitches.
    for (const x of [0, S / 2]) {
      const sh = g.createLinearGradient(x - 10, 0, x + 14, 0);
      sh.addColorStop(0, 'rgba(40,28,14,0)'); sh.addColorStop(0.42, 'rgba(40,28,14,.32)'); sh.addColorStop(0.5, 'rgba(255,240,210,.18)'); sh.addColorStop(1, 'rgba(40,28,14,0)');
      g.fillStyle = sh; g.fillRect(x - 10, 0, 24, S);
      g.fillStyle = 'rgba(50,36,20,.55)';
      for (let y = 0; y < S; y += 9) { g.fillRect(x - 5, y, 1.4, 4.5); g.fillRect(x + 7, y + 4, 1.4, 4.5); }
    }
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return t;
  }

  /** The charts lie on a sail spread over the captain's table, under a pool of lamplight; each sheet casts a soft shadow. */
  private chartTable(): THREE.Group {
    const g = new THREE.Group();
    const cloth = this.sailcloth();
    cloth.repeat.set(300 / 18, 300 / 18);
    const table = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshLambertMaterial({ map: cloth, color: 0x6c6c6c }));
    table.renderOrder = 1; // after the charts, so what they cover is never shaded
    table.rotation.x = -Math.PI / 2; table.position.y = -1.2;
    const canvasTex = (draw: (c: CanvasRenderingContext2D) => void) => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 256;
      draw(cv.getContext('2d')!);
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
    };
    // Lamplight falls off into darkness away from the charts.
    const dusk = canvasTex((c) => {
      const r = c.createRadialGradient(128, 128, 30, 128, 128, 128);
      r.addColorStop(0, 'rgba(13,11,8,0)'); r.addColorStop(0.32, 'rgba(13,11,8,.18)'); r.addColorStop(0.62, 'rgba(13,11,8,.7)'); r.addColorStop(1, 'rgba(13,11,8,1)');
      c.fillStyle = r; c.fillRect(0, 0, 256, 256);
    });
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(96, 96), new THREE.MeshBasicMaterial({ map: dusk, transparent: true, depthWrite: false }));
    pool.rotation.x = -Math.PI / 2; pool.position.y = -1.18;
    const far = new THREE.Mesh(new THREE.RingGeometry(47, 200, 48), new THREE.MeshBasicMaterial({ color: C.ink }));
    far.rotation.x = -Math.PI / 2; far.position.y = -1.17;
    const soft = canvasTex((c) => {
      c.filter = 'blur(14px)'; c.fillStyle = 'rgba(0,0,0,.85)'; c.fillRect(36, 36, 184, 184);
    });
    for (let i = 0; i < 2; i++) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(N + 4, N + 4), new THREE.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false }));
      s.rotation.x = -Math.PI / 2;
      this.paperShadows.push(s);
      g.add(s);
    }
    g.add(table, pool, far);
    return g;
  }

  /** Choose the 3D quality: 'auto' starts high and steps down on a slow machine. Remembered between visits. */
  setQuality(q: Quality) {
    this.qualityPref = q;
    try { localStorage.setItem('tsc:quality', q); } catch { /* storage unavailable */ }
    if (this.phone) { const was = this.renderer.shadowMap.enabled; this.stepTo(0); if (was !== this.shadows()) this.toWarm = true; try { localStorage.removeItem('tsc:step'); } catch { /* storage unavailable */ } return; }
    if (q === 'low') this.lower();
    else { this.raise(); this.frames = 0; this.slow = 0; }
  }
  getQuality(): Quality { return this.qualityPref; }

  /** The look of the 3D table: the engraved print (default) or pixel art. Remembered between visits. */
  setStyle(style: 'print' | 'pixel') {
    try { localStorage.setItem('tsc:style', style); } catch { /* storage unavailable */ }
    if ((style === 'pixel') === !!this.pixel) return;
    if (style === 'pixel') this.pixel = new Pixel(this.renderer, this.scene, this.camera);
    else { this.pixel?.dispose(); this.pixel = null; }
    this.resize();
  }
  getStyle(): 'print' | 'pixel' { return this.pixel ? 'pixel' : 'print'; }
  private pixel: Pixel | null = null;
  /** Choose how water is drawn around hulls (0 to 4); see Sea.wake. */
  setWake(n: number) { Sea.wake = n; }

  private refreshMaterials() {
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (m) for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true;
    });
  }

  /** Low quality draws one pixel per point of the screen, a quarter of what a Retina display has; the page's own
   *  costly touches (moving filters and blends over the picture) go too: see `.lowq` in hud.css. */
  private sharpness() {
    const most = this.phone && this.qualityPref === 'auto' ? SeaScene.STEPS[this.step][0] : 2;
    this.renderer.setPixelRatio(this.quality === 'low' ? 1 : Math.min(devicePixelRatio, most));
    document.documentElement.classList.toggle('lowq', this.quality === 'low');
  }

  private raise() {
    if (this.quality === 'high') return;
    this.quality = 'high';
    this.post = new Post(this.renderer, this.scene, this.camera);
    this.renderer.shadowMap.enabled = true;
    this.sun.castShadow = true;
    for (const p of this.shadowPlanes) p.visible = true;
    this.sharpness();
    this.refreshMaterials();
    this.resize();
    this.toWarm = true;
  }

  private lower() {
    if (this.quality === 'low' && !this.post && !this.renderer.shadowMap.enabled) return;
    this.quality = 'low';
    this.post = null;
    this.renderer.shadowMap.enabled = false;
    this.sun.castShadow = false;
    for (const p of this.shadowPlanes) p.visible = false;
    this.sharpness();
    this.refreshMaterials();
    this.resize();
    this.toWarm = true;
  }

  /** Warm light on your turn, colder on the enemy's. */
  /** Debug: how strongly the wind shows (streaks and the drift of the strokes on the water). */
  setWindStrength(k: number) { this.weather.windStrength = k; Sea.windStrength = k; }
  /** A strong gust across the charts, to show plainly which way the wind blows. */
  blow() { this.weather.blow(); }
  /** Debug: call up a sky now, or clear it. */
  sky(what: 'sun' | 'aurora' | 'clear') { this.weather.force(what); }
  private turnGrade = new THREE.Vector3(1.04, 1, 0.94);
  setTurn(mine: boolean) { this.turnGrade.set(mine ? 1.04 : 0.8, mine ? 1 : 0.86, mine ? 0.94 : 0.96); }

  /** A message in a bottle crosses from one chart to the other. Resolves when it lands. */
  bottle(to: Side, stay: boolean): Promise<void> {
    const from: Side = to === 'own' ? 'enemy' : 'own';
    // From a square near the middle of the thrower's chart to one near the middle of the other.
    const mid = () => Math.floor(N / 2) - 3 + Math.floor(Math.random() * 6);
    const a = cellCenter({ side: from, x: mid(), y: mid() }).setY(0.6), land = cellCenter({ side: to, x: mid(), y: mid() }).setY(0.1);
    const dist = a.distanceTo(land);
    const g = bottleModel();
    this.misc.add(g);
    this.sound('bottleThrow');
    return new Promise((res) => this.bottles.push({
      g, from: a, to: land, t0: this.time, dur: 1.2 + dist * 0.045, peak: 2.2 + dist * 0.22,
      yaw: Math.atan2(-(land.z - a.z), land.x - a.x), spin: 2 + Math.floor(Math.random() * 2), stay, done: res,
    }));
  }
  /** The bottle that washed up has been read: it sinks away. */
  clearBottles() { for (const b of this.bottles) b.stay = false; }

  /** The tide turns: a wave crosses both charts in its direction. */
  tide(dx: number, dy: number) {
    this.seas.own.tide(dx, dy, this.time); this.seas.enemy.tide(dx, dy, this.time);
    this.sound('splash'); setTimeout(() => this.sound('splash'), 900);
  }

  /** Build the charts again at the current size (N), when a battle on a different size begins. */
  private rebuildBoard() {
    this.boardN = N;
    layOut();
    for (const side of ['enemy', 'own'] as Side[]) {
      const old = this.seas[side];
      this.scene.remove(old.mesh); old.mesh.geometry.dispose();
      const mat = old.mesh.material as THREE.ShaderMaterial;
      (mat.uniforms.uMap?.value as THREE.Texture | undefined)?.dispose(); mat.dispose();
      this.seas[side] = new Sea(side === 'enemy');
      this.scene.add(this.seas[side].mesh);
    }
    for (const sh of this.shadowPlanes) { sh.geometry.dispose(); sh.geometry = new THREE.PlaneGeometry(N, N, 32, 32).rotateX(-Math.PI / 2); }
    for (const ps of this.paperShadows) { ps.geometry.dispose(); ps.geometry = new THREE.PlaneGeometry(N + 4, N + 4); }
    this.sunReach();
    origin = this.solo ? APART : STACKED; this.laid = false; this.zoom = 1; this.target.copy(this.home());
    this.resize();
  }

  /** Forget every ship and mark: a new battle is starting. */
  reset() {
    if (this.boardN !== N) this.rebuildBoard();
    if (this.cine) { const c = this.cine; this.cine = null; this.target.copy(c.from); this.zoom = c.fromZoom; this.place(); c.done(); }
    for (const o of this.ships.values()) this.shipsGroup.remove(o.root);
    this.ships.clear(); this.marks.clear(); this.misc.clear(); this.hl.clear();
    this.blasts.length = 0; this.chunks.length = 0; this.flotsam.length = 0; this.flashAmt = 0; this.hitStop = 0;
    this.beats.length = 0; this.tempo = 1; this.finale.clear(); this.kraken.drop(); this.feasting = 0;
    this.seas.own.clear(); this.seas.enemy.clear();
    this.kraken.setZone(null);
    this.rain(false);
    this.ambience(false);
    this.ghosts.clear(); this.ghostKey = '';
    this.last = null;
    this.weather.freshWind(); this.seas.own.windFresh = true; this.seas.enemy.windFresh = true;
  }

  /* ---------- camera ---------- */
  private place() {
    this.camPos.copy(this.dir).multiplyScalar(this.baseDist * this.zoom).add(this.target);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
  }

  /** Where the camera looks when it is drawn all the way out: between the charts, or at the only one shown. */
  private home() { return new THREE.Vector3(0, 0, this.solo && !this.pair ? origin[this.solo].z + HALF : 0); }
  private pair = false;
  /** The stage is wide enough (a tablet lying down) for the touch table to show both charts, side by side. */
  get both() { return this.pair; }
  /** With both charts side by side the view stops at their outer edges: no bare table where squares could be. */
  private edge(zoom: number) { const f = this.free!(); return Math.max(0, this.extent.x + 1.2 - ((innerWidth - f.left - f.right) / 2) * (zoom / this.cellPx)); }
  private clampTarget() {
    const h = this.home();
    const x = this.pair ? this.edge(this.zoom) : this.extent.x;
    this.target.x = Math.max(h.x - x, Math.min(h.x + x, this.target.x));
    this.target.z = Math.max(h.z - this.extent.z, Math.min(h.z + this.extent.z, this.target.z));
  }

  /* ---------- one chart at a time (the phone's table) ---------- */
  /** Show one chart at a time from now on, fitted into the page's free part. */
  oneChart(side: Side, free: () => Insets) { this.free = free; this.solo = side; this.laid = false; this.resize(); }
  /** Glide to a chart, drawn all the way out; resolves when it is in view. */
  look(side: Side): Promise<void> {
    if (!this.free) return Promise.resolve();
    const moved = this.solo !== side;
    this.solo = side;
    // In the middle of a close look, the camera comes back to the chart asked for.
    if (this.cine) { this.cine.from = this.home(); this.cine.fromZoom = 1; return Promise.resolve(); }
    return this.glideTo(this.home(), 1, moved ? 420 : 260);
  }
  /** Draw near a square so it is at least `px` wide on the page; one already near enough only slides into view. */
  approach(c: Cell, px: number) {
    if (this.cine) return;
    const zoom = Math.min(1, Math.max(0.25, this.cellPx / px)), at = cellCenter(c), h = this.pair ? new THREE.Vector3(origin[c.side].x + HALF, 0, origin[c.side].z + HALF) : this.home();
    const near = Math.abs((this.glide?.tz ?? this.zoom) - zoom) < 0.02, to = near ? (this.glide?.to ?? this.target).clone() : at.clone();
    // Keep the square in the middle part of the view, and the view on the chart.
    const slack = HALF * zoom * 0.62, room = Math.max(0, HALF + 0.7 - HALF * zoom);
    for (const k of ['x', 'z'] as const) {
      to[k] = Math.max(at[k] - slack, Math.min(at[k] + slack, to[k]));
      to[k] = Math.max(h[k] - room, Math.min(h[k] + room, to[k]));
    }
    if (this.pair) { const e = this.edge(zoom); to.x = Math.max(-e, Math.min(e, to.x)); }
    void this.glideTo(to, zoom, near ? 160 : 260);
  }
  private glideTo(to: THREE.Vector3, zoom: number, ms: number): Promise<void> {
    this.glide?.done(); this.glide = null;
    if (calm || (this.target.distanceTo(to) < 0.01 && Math.abs(this.zoom - zoom) < 0.001)) { this.target.copy(to); this.zoom = zoom; this.place(); return Promise.resolve(); }
    return new Promise((done) => { this.glide = { from: this.target.clone(), to, fz: this.zoom, tz: zoom, t0: performance.now(), ms, done }; });
  }
  private glideFrame() {
    const g = this.glide;
    if (!g) return;
    const u = Math.min(1, (performance.now() - g.t0) / g.ms), e = u * u * (3 - 2 * u);
    this.target.lerpVectors(g.from, g.to, e); this.zoom = g.fz + (g.tz - g.fz) * e;
    this.place();
    if (u >= 1) { this.glide = null; g.done(); }
  }
  /** The free part of the page has changed. */
  refit() { this.resize(); }
  /** How wide a square is on the page now, in CSS pixels. */
  cellWidth() { return this.cellPx / this.zoom; }
  /** The part of a chart now in view, as fractions of its side. */
  window(side: Side) {
    const o = origin[side];
    if (this.pair) {
      const u = this.cellWidth() * N, f = this.free!(), w = Math.min(1, (innerWidth - f.left - f.right) / u), h = Math.min(1, (innerHeight - f.top - f.bottom) / u);
      const at = (v: number, k: number) => Math.max(0, Math.min(1 - k, v - k / 2));
      return { x: at((this.target.x - o.x) / N, w), y: at((this.target.z - o.z) / N, h), w: Math.max(w, h), h: Math.max(w, h) };
    }
    const s = Math.min(1, this.zoom * 1.06), clamp = (v: number) => Math.max(0, Math.min(1 - s, v));
    return { x: clamp((this.target.x - o.x) / N - s / 2), y: clamp((this.target.z - o.z) / N - s / 2), w: s, h: s };
  }
  /** Two fingers have been on the glass: the lift that follows is not a tap. */
  get pinching() { return this.pinched; }

  /** Slide the view over the charts, no further than their edges. */
  private slide(by: THREE.Vector3) {
    this.target.add(by);
    this.clampTarget();
    this.place();
  }
  private pinched = false;
  /** A ship is about to be lost in a great way: the part of the page (CSS pixels) it needs, and for how long. */
  onSpectacle: (r: { left: number; top: number; right: number; bottom: number }, secs: number) => void = () => {};
  private spectacle(o: ShipObj, at: THREE.Vector3, secs: number) {
    const r = this.canvas.getBoundingClientRect(), k = o.len * 0.5 + 2.4;
    const px = (x: number, y: number, z: number) => { const v = new THREE.Vector3(at.x + x, y, at.z + z).project(this.camera); return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }; };
    this.onSpectacle({ left: px(-k, 0, 0).x, right: px(k, 0, 0).x, top: px(0, o.end === 'thrown' ? 8 : 4.5, 0).y, bottom: px(0, 0, k).y }, secs);
  }

  private resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false);
    this.post?.setSize(w, h, this.renderer.getPixelRatio());
    this.pixel?.setSize(w, h);
    // Particles are sized in pixels of the picture they are drawn into: the small one in pixel art.
    this.fx.setScale(this.pixel ? this.pixel.rows * 1.4 : h * this.renderer.getPixelRatio() * 1.4);
    this.camera.aspect = w / h;
    // Three tables: the full desk, a phone lying down, and anything narrow (see "small screens" in hud.css).
    const low = h <= 480, wide = w > 1000 && !low;
    const safe = this.free ? this.free() : wide ? { left: 268, right: 232, top: w < 1400 ? 112 : 74, bottom: 196 }
      : low ? { left: 60, right: 60, top: 50, bottom: 84 } : { left: 6, right: 6, top: 116, bottom: 112 };
    // A few points more than the stage, so no edge shows as the bars fold.
    if (this.free) this.window0 = { left: Math.max(0, safe.left - 8), bottom: Math.max(0, safe.bottom - 8), width: w - Math.max(0, safe.left - 8) - Math.max(0, safe.right - 8), height: h - Math.max(0, safe.top - 8) - Math.max(0, safe.bottom - 8) };
    // Keep the charts' band in focus: the free space between the top bar and the helm.
    this.post?.setFocus(1 - (safe.top + (h - safe.bottom)) / 2 / h, (h - safe.top - safe.bottom) / h * 0.42);
    const sw = w - safe.left - safe.right, sh = h - safe.top - safe.bottom, was = this.pair;
    this.pair = !!this.solo && sw >= 900 && sw >= sh * 1.7;
    if (this.pair !== was) {
      // Twice the ground for the shadows: twice the picture they are drawn on.
      this.sunReach(); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; this.sun.shadow.mapSize.setScalar(this.pair ? 2048 : 1024);
    }
    const layout = this.pair ? ABREAST : this.solo ? APART : (wide || low) && w / h > 1.25 ? ABREAST : STACKED;
    const changed = layout !== origin || !this.laid;
    this.laid = true;
    origin = layout;
    (['enemy', 'own'] as Side[]).forEach((side, i) => {
      this.seas[side].mesh.position.set(origin[side].x + HALF, 0, origin[side].z + HALF);
      this.shadowPlanes[i].position.set(origin[side].x + HALF, 0, origin[side].z + HALF);
      this.paperShadows[i].position.set(origin[side].x + HALF + 0.5, -1.185, origin[side].z + HALF + 0.7);
    });
    this.dir.set(0, 1, this.solo ? 0.16 : layout === ABREAST ? 0.7 : 0.95).normalize();
    this.extent = this.solo && !this.pair ? { x: HALF, z: HALF } : layout === ABREAST ? { x: N + 0.75, z: HALF } : { x: HALF, z: N + 0.5 };
    this.camera.setViewOffset(w, h, (safe.right - safe.left) / 2, (safe.bottom - safe.top) / 2, w, h);
    this.camera.updateProjectionMatrix();
    const zoom = this.zoom, target = this.target.clone();
    const home = this.home();
    this.zoom = 1; this.target.copy(home);
    const ex = this.extent.x + 0.6, ez = this.extent.z + 0.6;
    for (this.baseDist = 14; this.baseDist < 260; this.baseDist += 0.5) {
      this.place();
      const ok = [[-ex, -ez], [ex, -ez], [-ex, ez], [ex, ez]].every(([x, z]) => {
        const v = new THREE.Vector3(home.x + x, 0, home.z + z).project(this.camera);
        const px = ((v.x + 1) / 2) * w, py = ((1 - v.y) / 2) * h;
        return px >= safe.left && px <= w - safe.right && py >= safe.top && py <= h - safe.bottom;
      });
      if (ok) break;
    }
    this.cellPx = ((new THREE.Vector3(home.x + 0.5, 0, home.z).project(this.camera).x - new THREE.Vector3(home.x - 0.5, 0, home.z).project(this.camera).x) / 2) * w;
    if (!changed) { this.zoom = zoom; this.target.copy(target); }
    this.place();
    if (changed && this.last) { for (const o of this.ships.values()) o.fresh = true; this.sync(this.last); }
  }

  private ground(ev: { clientX: number; clientY: number }): THREE.Vector3 | null {
    const r = this.canvas.getBoundingClientRect();
    const p = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    this.camera.position.copy(this.camPos);
    this.camera.updateMatrixWorld();
    this.ray.setFromCamera(p, this.camera);
    const hit = new THREE.Vector3();
    return this.ray.ray.intersectPlane(this.plane, hit) ? hit : null;
  }

  /** Zoom towards the square under the pointer. */
  private wheel(e: WheelEvent) {
    const before = this.ground(e);
    this.zoom = Math.min(1, Math.max(0.35, this.zoom * Math.exp(e.deltaY * 0.0012)));
    this.place();
    const after = this.ground(e);
    if (this.zoom >= 1 && e.deltaY > 0) this.target.copy(this.home()); // zooming all the way out re-centres
    else if (before && after) {
      this.target.add(before.sub(after));
      this.clampTarget();
    }
    this.place();
  }

  /** Screen position of a cell centre, in CSS pixels. */
  screen(c: Cell): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    this.camera.position.copy(this.camPos);
    this.camera.updateMatrixWorld();
    const v = cellCenter(c).project(this.camera);
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  /** Grid cell under a pointer event, or null when it is off both charts. */
  pick(ev: { clientX: number; clientY: number }): Cell | null {
    const hit = this.ground(ev);
    if (!hit) return null;
    for (const side of ['enemy', 'own'] as Side[]) {
      const x = Math.floor(hit.x - origin[side].x), y = Math.floor(hit.z - origin[side].z);
      if (x >= 0 && x < N && y >= 0 && y < N) return { side, x, y };
    }
    return null;
  }

  /** Move the camera in on `at` and back again; resolves once the player has their own view back. */
  private closeUp(at: THREE.Vector3, inDur: number, hold: number): Promise<void> {
    if (calm || this.cine) return Promise.resolve();
    this.pan = null; this.canvas.style.cursor = '';
    this.glide?.done(); this.glide = null;
    // One chart alone is already close: a shorter step in is enough.
    const zoom = this.pair ? 0.5 : this.solo ? 0.6 : Math.max(0.35, Math.min(this.zoom, 0.42));
    return new Promise((done) => {
      this.cine = { from: this.target.clone(), fromZoom: this.zoom, at: at.clone().setY(0), zoom, t0: this.time, inDur, hold, outDur: 1.1, done };
    });
  }
  private cineFrame(t: number) {
    const c = this.cine;
    if (!c) return;
    const e = (u: number) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
    const age = t - c.t0, back = age - c.inDur - c.hold;
    const k = back > 0 ? 1 - e(back / c.outDur) : e(age / c.inDur);
    this.target.lerpVectors(c.from, c.at, k);
    this.zoom = c.fromZoom + (c.zoom - c.fromZoom) * k;
    this.place();
    if (back >= c.outDur) { this.target.copy(c.from); this.zoom = c.fromZoom; this.place(); this.cine = null; c.done(); }
  }

  private shake(a: number) { if (!calm) this.shakeAmt = Math.max(this.shakeAmt, a); }

  /* ---------- per-frame ---------- */
  private frame(dt: number, t: number) {
    // Under the storm front the sea runs high, on both charts (kept flat when motion is to be kept down).
    const st = this.stormy && !calm ? this.last?.pub.storm : undefined;
    stepGale(dt, st ? { row: st.row, rows: st.rows ?? 3 } : null, [origin.own, origin.enemy]);
    if (gale.k > 0.3 && Math.random() < dt * 2.2 * gale.rows * gale.k) {
      // Spray torn off a crest.
      const o = Math.random() < 0.5 ? origin.own : origin.enemy, x = o.x + Math.random() * N, z = o.z + gale.y0 + (0.15 + 0.7 * Math.random()) * gale.rows, y = waveH(x, z, t);
      if (y > 0.12) this.fx.spray(new THREE.Vector3(x, y + 0.05, z));
    }
    setShipTime(t);
    this.embers.length = 0;
    const k = 1 - Math.exp(-dt * 7);
    for (const o of this.ships.values()) {
      if (o.fresh) { o.root.position.copy(o.pos); o.root.rotation.y = o.yaw; o.fresh = false; }
      const before = o.root.position.clone();
      let swing: number;
      if (o.arc) {
        // Round the turning square: the hull's offset from it turns with her, and any spring she warped on
        // (her new middle not where the swing alone would put it) is taken up as she comes round.
        const r = o.arc, u = Math.min(1, (this.time - r.t0) / r.dur), e = u * u * (3 - 2 * u), th = r.by * e;
        const off = r.from.clone().sub(r.at), c = Math.cos(th), sn = Math.sin(th);
        const swung = new THREE.Vector3(off.x * c + off.z * sn, 0, -off.x * sn + off.z * c).add(r.at);
        const end = new THREE.Vector3(off.x * Math.cos(r.by) + off.z * Math.sin(r.by), 0, -off.x * Math.sin(r.by) + off.z * Math.cos(r.by)).add(r.at);
        o.root.position.copy(swung).add(o.pos.clone().sub(end).multiplyScalar(e));
        o.root.rotation.y = r.yaw0 + th;
        // She heels into the turn, most in the middle of it.
        swing = Math.sign(r.by) * Math.sin(u * Math.PI) * 0.35;
        if (u >= 1) { o.arc = undefined; o.root.position.copy(o.pos); o.root.rotation.y = o.yaw; }
      } else {
        o.root.position.lerp(o.pos, k);
        swing = Math.atan2(Math.sin(o.yaw - o.root.rotation.y), Math.cos(o.yaw - o.root.rotation.y));
        o.root.rotation.y += swing * k;
      }
      const sea = this.seas[o.side], p = o.root.position;
      // A ship sunk by the last blow stays afloat a beat (she has just been hit), then her magazine goes up.
      if (o.state === 'afloat' && o.sinkAt !== undefined && !o.handled && this.time >= o.sinkAt) {
        // One given to the deep goes as any other does.
        this.fate(o); this.sinkNow(o);
      }
      if (o.state === 'afloat') {
        // A moving hull leaves a wake and heels into its turn.
        const speed = before.distanceTo(p) / Math.max(dt, 1e-3), turning = Math.abs(swing);
        if (speed > 0.3 && !Sea.wake) sea.bump(Math.floor(before.x - origin[o.side].x), Math.floor(before.z - origin[o.side].z), 0.06);
        const bob = calm ? 0 : 1;
        // Water in her: she settles, heels towards her holes and is heavy by that end.
        const low = o.kind === 'ironclad' ? 0.05 : 0.11; // her deck is nearly awash as it is
        let list = 0, trim = 0;
        for (const l of o.leaks) { list += l.out * low; trim -= (l.at.x / o.len) * low; }
        o.list = (o.list ?? 0) + (list - (o.list ?? 0)) * Math.min(1, dt * 0.9); o.trim = (o.trim ?? 0) + (trim - (o.trim ?? 0)) * Math.min(1, dt * 0.9);
        // Ride the bending chart: rise with it and lean with its slope along and across the hull.
        const cy = Math.cos(o.root.rotation.y), sy = Math.sin(o.root.rotation.y), half = o.len * 0.35;
        const fore = waveH(p.x + cy * half, p.z - sy * half, t) - waveH(p.x - cy * half, p.z + sy * half, t);
        const beam = waveH(p.x + sy * 0.3, p.z + cy * 0.3, t) - waveH(p.x - sy * 0.3, p.z - cy * 0.3, t);
        o.tilt.position.y += (waveH(p.x, p.z, t) * bob + o.lift - Math.abs(o.list) * 0.3 - o.tilt.position.y) * Math.min(1, k * 2);
        o.tilt.rotation.x = bob * (0.04 * Math.sin(t * 1.25 + o.phase) - Math.atan2(beam, 0.6)) + turning * 0.5 + o.list;
        o.tilt.rotation.z = bob * (0.015 * Math.sin(t * 0.9 + o.phase * 2.3) + Math.atan2(fore, half * 2)) - Math.min(0.06, speed * 0.02) + o.trim;
        if (o.danger) {
          const pulse = 0.5 + 0.5 * Math.sin(t * (o.danger === 'drowned' ? 6 : 3.5));
          for (const m of o.model.mats) { m.uniforms.uTint.value.setHex(C.amber); m.uniforms.uTintAmt.value = (o.danger === 'drowned' ? 0.3 : 0.15) + 0.35 * pulse; }
        }
        if (o.charge) for (const m of o.model.mats) { m.uniforms.uTint.value.setRGB(2.4, 0.95, 0.16); m.uniforms.uTintAmt.value = o.charge * (0.55 + 0.2 * Math.sin(t * 60)); }
        // The wake builds quickly under way and lingers a moment after she stops, as real wakes do.
        const want = Math.min(1, speed / 1.2), was = o.way ?? 0;
        o.way = was + (want - was) * Math.min(1, dt * (want > was ? 6 : 0.7));
        if (!Sea.wake) for (const [x, y] of o.cells) sea.hold(x, y, 0.55);
        // At rest, a deck gun keeps its muzzle trained on the enemy's chart, whichever way the hull lies.
        const gun = o.model.gun;
        if (gun && o.side === 'own' && !o.laying) {
          const to = cellCenter({ side: 'enemy', x: N / 2, y: N / 2 });
          o.tilt.updateMatrixWorld(true);
          const local = gun.pivot.parent!.worldToLocal(to);
          const want = Math.atan2(-(local.z - gun.pivot.position.z), local.x - gun.pivot.position.x);
          const d = Math.atan2(Math.sin(want - gun.pivot.rotation.y), Math.cos(want - gun.pivot.rotation.y));
          gun.pivot.rotation.y += d * Math.min(1, dt * 3);
        }
        if (o.model.funnel && !o.peek) this.fx.funnel(o.root.localToWorld(o.model.funnel.clone().setY(o.model.funnel.y + o.tilt.position.y)), dt);
      } else if (o.abyss) this.hauled(o, dt, t);
      else {
        // Each class goes down in its own way: she lists, then her bow or stern lifts, then she slides under.
        const pr = SINKING[o.kind], u = o.sink;
        if (o.state === 'sinking') {
          const was = o.sink;
          o.sink = Math.min(1, o.sink + dt / pr.dur);
          this.fx.bubbles(p.clone().setY(0.1), dt);
          if (pr.steam) this.fx.steam(o.tilt.localToWorld(new THREE.Vector3(0, 0.3, 0)), dt, 1 - o.sink);
          if (o.sink > 0.62) this.fx.whirl(p.clone().setY(0.1), dt, 0.5 + o.len * 0.12);
          for (const [x, y] of o.cells) sea.hold(x, y, 0.9);
          if (o.sink > 0.45) o.model.sails.visible = false;
          if (was < 0.5 && o.sink >= 0.5) this.flotsamFrom(o);
          // Down she goes, through the paper, and the water closes over her: nothing is left to block the way.
          if (o.sink >= 1) { o.state = 'wreck'; o.root.visible = false; }
        }
        const ss = (a: number, b: number) => { const x = Math.max(0, Math.min(1, (u - a) / (b - a))); return x * x * (3 - 2 * x); };
        const roll = ss(0, 0.5), pitch = ss(0.25, 0.8), down = ss(0.15, 1) ** 1.4;
        o.tilt.position.y = waveH(p.x, p.z, t) * (calm ? 0 : 1) * (1 - down) - pr.depth * down;
        o.tilt.rotation.x = pr.roll * roll;
        o.tilt.rotation.z = pr.pitch * pitch;
        for (const m of o.model.mats) { m.uniforms.uTint.value.setHex(0x17120b); m.uniforms.uTintAmt.value = 0.55 * down; }
        if (o.flight) this.aloft(o, o.flight, waveH(p.x, p.z, t) * (calm ? 0 : 1));
        if (o.half) this.broken(o, u, waveH(p.x, p.z, t) * (calm ? 0 : 1));
      }
      if (o.state !== 'wreck') for (const f of o.fires) this.embers.push(o.tilt.localToWorld(f.clone()));
      // Water pours from every hole; where it falls, the sea froths.
      for (const l of o.leaks) {
        l.foam.visible = o.state === 'afloat';
        if (o.state !== 'afloat') continue;
        const w = o.tilt.localToWorld(l.at.clone()), yaw = o.root.rotation.y, age = t - l.since;
        w.x += Math.sin(yaw) * l.out * 0.06; w.z += Math.cos(yaw) * l.out * 0.06; w.y = waveH(w.x, w.z, t) + 0.1;
        l.foam.position.copy(o.root.worldToLocal(w.clone()));
        this.fx.leak(w, new THREE.Vector3(Math.sin(yaw) * l.out, 0, Math.cos(yaw) * l.out), dt, age < 2.5 ? 3 - age * 0.8 : 1);
      }
    }
    for (const e of this.embers0) this.embers.push(e);
    for (const e of this.embers) this.fx.ember(e, dt);
    breachTime(calm ? 0 : t);
    for (const w of this.wells) this.fx.well(w, dt);
    this.flames.forEach((f, i) => { f.scale.y = 1 + 0.22 * Math.sin(t * 9 + i * 1.7); });
    for (const p of this.puffs) { p.s.position.set(p.base.x + 0.5 * Math.sin(t * 0.3 + p.ph), p.base.y + 0.12 * Math.sin(t * 0.5 + p.ph * 2), p.base.z + (p.dz ?? 0.4) * Math.cos(t * 0.24 + p.ph)); }
    this.glints.forEach((g, i) => {
      const inner = g.userData.inner as THREE.Object3D | undefined;
      if (!inner) return;
      inner.position.y = 0.035 * Math.sin(t * 1.6 + i * 1.3);
      // Chests turn slowly; a seal keeps its kraken facing the captain.
      inner.rotation.y = g.userData.spin ? g.userData.spin * t + i : 0;
      inner.rotation.z = g.userData.spin ? 0.06 * Math.sin(t * 1.1 + i) : 0;
      const glow = g.userData.glow as THREE.Mesh | undefined;
      if (glow) (glow.material as THREE.MeshBasicMaterial).opacity = 0.32 + 0.22 * Math.sin(t * 2.4 + i);
    });
    this.kraken.update(dt, t);
    // The sea swirls round every root, and boils as the arms come up or go down.
    for (const { at, stir } of this.kraken.roots()) {
      this.fx.whirl(at.clone().setY(0.1), dt * 0.35, 0.42);
      if (stir > 0.08 && Math.random() < dt * 9 * stir) this.fx.splashSmall(at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.1, (Math.random() - 0.5) * 0.5)));
    }
    // Everything lying on the chart follows its swell.
    const swell = calm ? () => 0 : (x: number, z: number) => waveH(x, z, t);
    for (const grp of [this.marks, this.hl]) for (const c of grp.children) {
      if (c.userData.drape) { this.drape(c as THREE.Mesh, swell); continue; }
      c.userData.y0 ??= c.position.y;
      c.position.y = c.userData.y0 + swell(c.position.x, c.position.z);
      // A flat mark lies along the wave under it, or a steep one would cut through it.
      if (c.userData.flat) {
        const { x, z } = c.position, on = !calm && galeAt(x, z) > 0;
        c.rotation.z = on ? Math.atan((swell(x + 0.2, z) - swell(x - 0.2, z)) / 0.4) : 0; c.rotation.x = on ? -Math.atan((swell(x, z + 0.2) - swell(x, z - 0.2)) / 0.4) : 0;
      }
    }
    for (const sh of this.shadowPlanes) if (sh.visible) this.drape(sh, swell);
    for (const g of this.ghosts.children) g.position.y = (g.userData.y0 ?? 0) + swell(g.position.x, g.position.z);
    if (this.stormy && (this.nextBolt -= dt) < 0) {
      this.nextBolt = 2.5 + Math.random() * 5;
      this.seas.own.flash(); this.seas.enemy.flash();
      // The bolt comes down somewhere under the front, on either chart.
      const st = this.last?.pub.storm, side: Side = Math.random() < 0.5 ? 'own' : 'enemy';
      if (st) this.weather.strike(cellCenter({ side, x: Math.floor(Math.random() * N), y: st.row + Math.floor(Math.random() * (st.rows ?? 3)) }));
      this.sound('thunder');
    }
    // The water around each hull follows her real outline, heading and way.
    for (const side of ['own', 'enemy'] as Side[]) {
      const list = [];
      for (const o of this.ships.values()) {
        if (o.side !== side || o.state === 'wreck' || o.peek || (o.flight && o.flight.step < 2) || o.abyss?.broken || !o.root.visible || !o.root.parent) continue;
        const p = o.root.position, y = o.root.rotation.y, f = (o.foot ??= this.footprint(o));
        const cx = p.x + Math.cos(y) * f.cx + Math.sin(y) * f.cz, cz = p.z - Math.sin(y) * f.cx + Math.cos(y) * f.cz;
        list.push({ x: cx - origin[side].x, y: cz - origin[side].z, dir: -y, half: f.half, beam: f.beam, speed: o.state === 'afloat' ? o.way ?? 0 : 0 });
      }
      // Floating treasure sits in the water like a small hull.
      for (const tr of this.last?.pub.treasures ?? []) {
        if (tr.side !== this.last!.me || side !== 'own') continue;
        list.push({ x: tr.x + 0.5, y: tr.y + 0.5, dir: 0, half: 0.38, beam: 0.38, speed: 0 });
      }
      this.seas[side].setHulls(list);
    }
    this.seas.own.setGust(this.weather.gust); this.seas.enemy.setGust(this.weather.gust);
    this.seas.own.update(dt, t); this.seas.enemy.update(dt, t);
    this.weather.update(dt, t, this.camera);
    this.onlySeen();
    // Under the northern lights the whole table goes dim and a little blue.
    const night = this.weather.night;
    this.hemi.intensity = 2.0 * (1 - 0.5 * night); this.sun.intensity = 1.7 * (1 - 0.65 * night);
    this.hemi.color.setRGB(1, 0.945 - 0.15 * night, 0.81 + 0.1 * night);
    const grade = this.pixel?.grade ?? this.post?.grade;
    grade?.copy(this.turnGrade).multiply(new THREE.Vector3(1 - 0.42 * night, 1 - 0.32 * night, 1 - 0.18 * night));
    // A great blast lights the whole table warm for a moment.
    if (this.flashAmt > 0) { const f = this.flashAmt ** 2; grade?.multiply(new THREE.Vector3(1 + 0.9 * f, 1 + 0.55 * f, 1 + 0.2 * f)); }
    for (const b of [...this.bottles]) {
      const k = Math.min(1, (t - b.t0) / b.dur);
      if (k < 1) {
        // Thrown: a ballistic arc (constant speed across, parabola up and down), tumbling end over end.
        const p = b.from.clone().lerp(b.to, k);
        p.y = b.from.y + (b.to.y - b.from.y) * k + 4 * b.peak * k * (1 - k);
        b.g.position.copy(p);
        b.g.rotation.set(0, b.yaw, -b.spin * k * Math.PI * 2);
      } else {
        if (!b.landed) { b.landed = t; this.fx.water(b.to.clone().setY(0.1)); this.sound('bottleSplash'); if (b.done) { const d = b.done; b.done = undefined; d(); } }
        // Afloat where it fell: it rides the swell, lying on its side.
        const s = t - b.landed;
        b.g.position.set(b.to.x, (calm ? 0 : waveH(b.to.x, b.to.z, t)) + 0.1 + 0.04 * Math.sin(t * 2.4) - (b.stay ? 0 : s * 0.25), b.to.z);
        b.g.rotation.set(0.25 * Math.sin(t * 1.7), b.yaw, 0.18 * Math.sin(t * 2.1));
        if (!b.stay) {
          // The sender only sees it splash down and slip under.
          b.fade = Math.max(0, (b.fade ?? 1) - dt * 0.9);
          b.g.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material & { opacity: number } | undefined; if (m) { m.transparent = true; m.opacity = Math.min(m.opacity, b.fade!); } });
          if (b.fade <= 0) { this.misc.remove(b.g); this.bottles.splice(this.bottles.indexOf(b), 1); }
        }
      }
    }
    // Now and then a gull cries overhead (they keep away from storms).
    if ((this.nextGull -= dt) < 0) { this.nextGull = 14 + Math.random() * 26; if (this.weather.gullsHere && this.last?.pub.phase === 'battle') this.sound('gull'); }
    this.blastFrame(dt, t);
    this.fx.update(dt);
    this.shakeAmt *= Math.exp(-dt * 7);
    this.glideFrame(); this.cineFrame(t);
    this.camera.position.copy(this.camPos);
    if (this.shakeAmt > 0.002) this.camera.position.add(new THREE.Vector3((Math.random() - 0.5) * this.shakeAmt, (Math.random() - 0.5) * this.shakeAmt, 0));
    if (this.toWarm) { this.toWarm = false; this.warm(t); this.drawn = 0; }
    this.picture(t);
  }
  private picture(t: number) {
    if (this.pixel) this.pixel.render(); else if (this.post) this.post.render(t);
    else if (this.window0) {
      // The phone's bars hide the rest of the page for good: nothing is painted under them.
      const { left, bottom, width, height } = this.window0;
      this.renderer.setScissorTest(true); this.renderer.setScissor(left, bottom, width, height);
      this.renderer.render(this.scene, this.camera);
      this.renderer.setScissorTest(false);
    } else this.renderer.render(this.scene, this.camera);
  }
  private window0: { left: number; bottom: number; width: number; height: number } | null = null;

  private toWarm = false;
  /**
   * Draw once everything a battle may call for (balls, wreckage, flames, every class of ship, the Kraken, the rain),
   * so its shaders are built and its models are on the graphics card before the first gun is fired, not as it fires.
   * The true picture is drawn over it in the same frame: nobody sees this one.
   */
  private warm(t: number) {
    const all = new THREE.Group(), box = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    for (const m of Object.values(M)) all.add((m as THREE.LineBasicMaterial).isLineBasicMaterial ? new THREE.LineSegments(box, m) : new THREE.Mesh(box, m));
    all.add(new THREE.Mesh(box, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5, depthWrite: false })), new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false })));
    all.add(treasureModel('seal', false), treasureModel('gold', false), buoy('0'), bottleModel());
    for (const kind of Object.keys(SINKING) as Kind[]) for (const ghost of [false, true]) {
      const m = buildShip(kind, 3);
      if (ghost) for (const x of m.mats) x.transparent = true;
      all.add(m.body);
    }
    this.scene.add(all);
    const hidden: THREE.Object3D[] = [], culled: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      if (!o.visible && !this.shadowPlanes.includes(o as THREE.Mesh)) { hidden.push(o); o.visible = true; }
      if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; }
    });
    try { this.picture(t); } finally {
      this.scene.remove(all); box.dispose();
      for (const o of hidden) o.visible = false;
      for (const o of culled) o.frustumCulled = true;
    }
  }

  /** Measure a ship's hull below her deck (no sails, no bowsprit above it) in her own frame. */
  private footprint(o: ShipObj) {
    o.root.updateMatrixWorld(true);
    const inv = o.root.matrixWorld.clone().invert(), v = new THREE.Vector3(), m = new THREE.Matrix4();
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    const top = o.model.deckY * 0.9;
    o.model.body.traverse((c) => {
      const mesh = c as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry?.attributes.position) return;
      let sail = false;
      for (let a: THREE.Object3D | null = mesh; a; a = a.parent) if (a === o.model.sails) sail = true;
      if (sail) return;
      m.multiplyMatrices(inv, mesh.matrixWorld);
      const pos = mesh.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m);
        if (v.y > top) continue;
        x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z);
      }
    });
    if (!isFinite(x0)) return { cx: 0, cz: 0, half: o.len * 0.47, beam: 0.3 };
    const beam = (z1 - z0) / 2;
    return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, half: Math.max((x1 - x0) / 2, beam + 0.05), beam };
  }

  /* ---------- ships ---------- */
  private ship(key: string, kind: Kind, len: number, side: Side): ShipObj {
    let o = this.ships.get(key);
    if (o) return o;
    const model = buildShip(kind, len), root = new THREE.Group(), tilt = new THREE.Group(), decor = new THREE.Group();
    tilt.add(model.body, decor);
    root.add(tilt);
    this.shipsGroup.add(root);
    o = { root, tilt, model, decor, decorKey: '', kind, len, side, pos: new THREE.Vector3(), yaw: 0, phase: Math.random() * 6.28, state: 'afloat', sink: 0, lift: 0, fires: [], leaks: [], cells: [], fresh: true };
    this.ships.set(key, o);
    return o;
  }

  /** Lay a flat, subdivided sheet over the swell. */
  private drape(m: THREE.Mesh, swell: (x: number, z: number) => number) {
    const pos = m.geometry.attributes.position, a = pos.array as Float32Array, lift = m.userData.lift ?? 0.1, { x, z } = m.position;
    for (let i = 0; i < a.length; i += 3) a[i + 1] = swell(x + a[i], z + a[i + 2]) + lift;
    pos.needsUpdate = true;
  }

  private aim(o: ShipObj, s: Pick<Ship, 'x' | 'y' | 'dir' | 'len' | 'rev'>) {
    const cs = shipCells(s), a = cellCenter({ side: o.side, x: cs[0][0], y: cs[0][1] }), b = cellCenter({ side: o.side, x: cs[cs.length - 1][0], y: cs[cs.length - 1][1] });
    const yaw = [0, -Math.PI / 2, Math.PI, Math.PI / 2][headingOf(s)];
    // A new heading on a ship already afloat: she swings round in an arc about the square she turns on (the one
    // her old and new places share), instead of sliding and spinning at once.
    const by = Math.atan2(Math.sin(yaw - o.yaw), Math.cos(yaw - o.yaw));
    if (!o.fresh && o.state === 'afloat' && Math.abs(by) > 0.1 && !calm && this.last?.pub.phase === 'battle') {
      const shared = cs.filter(([x, y]) => o.cells.some(([p, q]) => p === x && q === y));
      const at = shared.length === 1 ? cellCenter({ side: o.side, x: shared[0][0], y: shared[0][1] }) : o.pos.clone();
      // About, she comes round the way her bow is already falling off; otherwise the short way.
      o.arc = { at, from: o.root.position.clone(), yaw0: o.root.rotation.y, by: Math.abs(Math.abs(by) - Math.PI) < 1e-3 ? Math.PI : by, t0: this.time, dur: 0.75 + Math.abs(by) * 0.35 };
    }
    o.pos.copy(a).add(b).multiplyScalar(0.5);
    o.yaw = yaw;
    o.cells = cs;
  }

  /** `hits` are in chart order (lowest square first); a ship facing west or north has her stern at the other end. */
  private decorate(o: ShipObj, chartHits: boolean[], chained: boolean, rev = false, chartFloods: boolean[] = []) {
    const hits = rev ? [...chartHits].reverse() : chartHits, n = chartHits.length;
    const holed = hits.map((h, i) => h && !!chartFloods[rev ? n - 1 - i : i]);
    // The hole is drawn on the side that is seen: which one that is changes as she turns.
    const toUs = Math.cos(o.yaw) > 0.5 ? 1 : Math.cos(o.yaw) < -0.5 ? -1 : Math.sin(o.yaw) * (o.pos.x > 0 ? -1 : 1) >= 0 ? 1 : -1;
    const key = hits.map((h, i) => (holed[i] ? (toUs > 0 ? 3 : 2) : h ? 1 : 0)).join('') + (chained ? 'c' : '');
    if (key === o.decorKey) return;
    o.decorKey = key;
    for (const c of o.decor.children) { const i = this.flames.indexOf(c); if (i >= 0) this.flames.splice(i, 1); }
    o.decor.clear();
    const old = o.leaks;
    for (const l of old) o.root.remove(l.foam);
    o.fires = []; o.leaks = [];
    o.model.crates.forEach((c, i) => { c.visible = !hits[i]; });
    hits.forEach((h, i) => {
      if (!h) return;
      // The sea coming in has put the fire out: a holed section spouts water instead.
      if (holed[i]) { this.hole(o, i + 0.5 - o.len / 2, toUs, old.find((l) => Math.abs(l.at.x - (i + 0.5 - o.len / 2)) < 0.4)?.since ?? (o.fresh ? -9 : this.time)); return; }
      const at = new THREE.Vector3(i + 0.5 - o.len / 2, o.model.deckY + 0.05, 0);
      const flame = new THREE.Mesh(G.flame, M.flame);
      flame.position.copy(at).setY(at.y + 0.22);
      o.decor.add(flame);
      this.flames.push(flame);
      o.fires.push(at.clone().setY(at.y + 0.3));
    });
    if (chained) for (const x of [-o.len / 2 + 0.5, o.len / 2 - 0.5]) { const r = new THREE.Mesh(G.torus, M.chain); r.position.set(x, o.model.deckY + 0.08, 0); o.decor.add(r); }
  }

  /** Tear a hole in her side at `x` along her keel, and let the water out of it. */
  private hole(o: ShipObj, x: number, out: number, since: number) {
    // Find the planks: a line in from abeam, at the height of the hole. Near bow and stern the hull falls away, so look inboard until it meets her.
    o.tilt.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(), side = new THREE.Vector3(0, 0, -out).transformDirection(o.tilt.matrixWorld);
    const at = new THREE.Vector3(x, HOLE_Y, out * (o.foot ??= this.footprint(o)).beam), n = new THREE.Vector3(0, 0, out);
    for (const dx of [0, 0.12, 0.24, 0.36, 0.5]) {
      const lx = x - Math.sign(x) * dx;
      ray.set(o.tilt.localToWorld(new THREE.Vector3(lx, HOLE_Y, out * 2)), side);
      const h = ray.intersectObject(o.model.body, true).find((q) => q.distance < 2.05);
      if (!h) continue;
      at.copy(o.tilt.worldToLocal(h.point.clone()));
      if (h.face) { n.copy(h.face.normal).transformDirection(h.object.matrixWorld).transformDirection(o.tilt.matrixWorld.clone().invert()); n.y = 0; if (n.z * out < 0.35) n.set(0, 0, out); n.normalize(); }
      break;
    }
    const b = breach(o.kind === 'ironclad');
    b.scale.setScalar(1.25); b.position.copy(at); b.rotation.y = Math.atan2(n.x, n.z);
    o.decor.add(b);
    const f = foam(0.95); o.root.add(f);
    o.leaks.push({ at: at.clone().addScaledVector(n, REACH * 1.25).setY(0), out, since, foam: f });
  }

  /* ---------- marks ---------- */
  private inks = new Map<string, THREE.MeshBasicMaterial>();
  private flat(geo: THREE.BufferGeometry, color: number, opacity: number, at: THREE.Vector3, y = 0.1) {
    // One material per colour and strength, kept: the marks are laid anew at every change on the chart.
    const k = `${color}:${opacity.toFixed(2)}`;
    let mat = this.inks.get(k);
    if (!mat) this.inks.set(k, (mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })));
    const m = new THREE.Mesh(geo, mat);
    m.position.set(at.x, y, at.z);
    m.userData.flat = true;
    this.marks.add(m);
    return m;
  }

  private drawSide(p: SidePub, side: Side, round: number, fogs: { x: number; y: number }[] = []) {
    const boxes: { x0: number; y0: number; x1: number; y1: number; color: number; opacity: number }[] = [];
    for (const s of p.shots) {
      if (this.hidden.has(`${side}:${s.x},${s.y}`)) continue;
      const age = round - s.round, fade = Math.max(0.3, 1 - age * 0.14), at = cellCenter({ side, x: s.x, y: s.y });
      if (s.result === 'miss') { this.flat(G.ring, C.ink, fade, at); this.flat(G.ring2, C.ink, fade, at); }
      else if (side === 'enemy') {
        this.flat(G.disc, s.result === 'clang' ? C.brass : C.wax, fade, at, 0.1);
        if (s.result === 'clang') this.flat(G.ring2, C.ink, fade, at, 0.11);
        else if (!s.sunk && s.flood) { if (age <= 1) { this.wells.push(new THREE.Vector3(at.x, 0.15, at.z)); const f = foam(1.5, true); f.position.set(at.x, 0.16, at.z); this.marks.add(f); } }
        else if (!s.sunk && age <= 1) {
          const flame = new THREE.Mesh(G.flame, M.flame);
          flame.position.set(at.x, 0.33, at.z);
          this.marks.add(flame);
          this.flames.push(flame);
          this.embers0.push(new THREE.Vector3(at.x, 0.4, at.z));
        }
      }
    }
    for (const d of p.debris) {
      if (round - d.round > 3) continue;
      const at = cellCenter({ side, x: d.x, y: d.y });
      [[-0.15, -0.1, 0.4], [0.12, 0.08, -0.7], [0.02, 0.2, 1.3]].forEach(([dx, dz, r]) => {
        const pl = new THREE.Mesh(G.plank, M.debris);
        pl.position.set(at.x + dx, 0.1, at.z + dz); pl.rotation.y = r;
        this.marks.add(pl);
      });
    }
    for (const s of p.spotted) {
      const age = round - s.round;
      if (age <= 3) this.flat(G.eye, side === 'enemy' ? C.amber : C.wax, Math.max(0.35, 1 - age * 0.25), cellCenter({ side, x: s.x, y: s.y }), 0.12);
    }
    for (const sc of p.scans) {
      if (round - sc.round > 4) continue;
      // The patch's outline is drawn into the sea, so the swell cannot hide it.
      boxes.push({ x0: sc.x - ZONE, y0: sc.y - ZONE, x1: sc.x + ZONE + 1, y1: sc.y + ZONE + 1, color: side === 'enemy' ? C.amber : C.wax, opacity: 0.9 });
      // Only my own readings carry a number; where the enemy scanned me, the box alone says so.
      // The reading floats on a small buoy moored at the patch's top-left corner, between squares, where no shot lands.
      if (side === 'enemy') {
        const corner = cellCenter({ side, x: sc.x - ZONE, y: sc.y - ZONE }).add(new THREE.Vector3(-0.5, 0, -0.5));
        const b = buoy(sc.count < 0 ? '?' : String(sc.count));
        b.position.set(corner.x, 0.05, corner.z);
        this.marks.add(b);
        this.glints.push(b);
      }
    }
    // The Spymaster's soundings: a buoy off the end of the line (east of a row, north of a column) carries the count
    // for as long as the line stays tinted (see refresh in main.ts).
    if (side === 'enemy') for (const sd of p.soundings ?? []) {
      if (round - sd.round > 1) continue;
      const at = cellCenter(sd.axis === 'row' ? { side, x: N - 1, y: sd.i } : { side, x: sd.i, y: 0 }), b = buoy(String(sd.count));
      b.position.set(at.x + (sd.axis === 'row' ? 0.7 : 0), 0.05, at.z - (sd.axis === 'row' ? 0 : 1.1));
      b.scale.setScalar(1.5);
      // On the chart's frame, clear of the squares and of the enemy's panel, with a sign large enough to read.
      const sign = (b.userData.inner as THREE.Group).children.find((c) => (c as THREE.Sprite).isSprite)!;
      sign.scale.setScalar(1.05); sign.position.y = 1.1;
      this.marks.add(b);
      this.glints.push(b);
    }
    this.seas[side].setBoxes(boxes);
    fogs.forEach((f, fi) => {
      const at = cellCenter({ side, x: f.x, y: f.y });
      for (let i = 0; i < 14; i++) {
        const a = (i * 2.4 + fi) % 6.28, r = (ZONE + 0.3) * Math.sqrt(((i * 7 + 3) % 14) / 14);
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, opacity: 0.6, depthWrite: false }));
        s.scale.setScalar(3 + (i % 3) * 0.6);
        const base = new THREE.Vector3(at.x + Math.cos(a) * r, 0.7 + (i % 4) * 0.12, at.z + Math.sin(a) * r);
        s.position.copy(base);
        this.marks.add(s);
        this.puffs.push({ s, base, ph: i * 1.7 });
      }
    });
  }
  private embers0: THREE.Vector3[] = [];
  /** Enemy squares where a ship was just holed. */
  private wells: THREE.Vector3[] = [];
  private hidden = new Set<string>();

  /** A flat tinted band over a block of cells. */
  private strip(side: Side, x: number, y: number, w: number, h: number, color: number, opacity: number, map?: THREE.Texture) {
    const geo = new THREE.PlaneGeometry(w, h, Math.max(1, Math.round(w * 2)), Math.max(1, Math.round(h * 2)));
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, map, transparent: true, opacity, depthWrite: false }));
    m.userData.drape = true; m.userData.lift = 0.095;
    m.frustumCulled = false;
    m.position.set(origin[side].x + x + w / 2, 0, origin[side].z + y + h / 2);
    this.marks.add(m);
  }

  /** She is lost already, or on her way down. */
  private gone(o: ShipObj) { return o.state !== 'afloat' || !!o.handled || o.sinkAt !== undefined; }

  /** Bring the scene in line with the current view. */
  sync(v: View) {
    this.last = v;
    this.hidden = v.hide || new Set();
    const veiled = (side: Side, s: Pick<Ship, 'x' | 'y' | 'dir' | 'len'>) => shipCells(s).some(([x, y]) => this.hidden.has(`${side}:${x},${y}`));
    const foe = (1 - v.me) as 0 | 1, seen = new Set<string>();
    const wreck = (o: ShipObj) => {
      if (o.state !== 'afloat') return;
      if (v.quiet) { o.state = 'wreck'; o.sink = 1; o.model.sails.visible = false; o.root.visible = false; }
      else if (o.sinkAt === undefined && !o.revealing && !o.handled) {
        // She takes the blow afloat; a beat later her magazine goes up and she starts down. A ship just revealed by
        // the shot that sank her (the enemy's) is seen whole first, a little longer.
        o.sinkAt = this.time + (o.fresh ? 0.75 : 0.35);
      }
    };
    for (const s of v.ships) {
      const key = 'o' + s.id, o = this.ship(key, s.kind, s.len, 'own');
      seen.add(key);
      this.aim(o, s);
      // Damage from a blow still in the air waits for it to land.
      const cs = shipCells(s), hits = s.hits.map((h, i) => h && !this.hidden.has(`own:${cs[i][0]},${cs[i][1]}`));
      if (s.sunk && (!veiled('own', s) || this.gone(o))) { wreck(o); this.decorate(o, [], false); continue; }
      this.decorate(o, hits, !!s.chained, !!s.rev, s.floods?.map((f, i) => f && !this.hidden.has(`own:${cs[i][0]},${cs[i][1]}`)));
      const sel = s.id === v.selectedId;
      o.lift = sel && v.lifted ? 0.45 : 0;
      for (const m of o.model.mats) { m.uniforms.uTint.value.setHex(v.invalid ? C.wax : C.amber); m.uniforms.uTintAmt.value = sel ? 0.5 : 0; }
      o.danger = sel ? undefined : v.danger?.[s.id];
    }
    for (const s of v.pub.sides[foe].sunk) {
      const key = `e${s.kind}:${s.x},${s.y}`;
      // While the ball that sinks her is in the air she is being drawn in by the shot itself: leave her be. A later
      // ball over her grave must leave her be too: dropped here, she would be made anew and sink all over again.
      if (veiled('enemy', s)) { const had = this.ships.get(key); if (had && (had.revealing || this.gone(had))) seen.add(key); continue; }
      const o = this.ship(key, s.kind, s.len, 'enemy');
      seen.add(key);
      this.aim(o, s);
      wreck(o);
    }
    for (const s of v.pub.sides[foe].revealed || []) {
      if (s.sunk) continue;
      const key = 'r' + s.id, o = this.ship(key, s.kind, s.len, 'enemy');
      seen.add(key);
      this.aim(o, s);
      this.decorate(o, s.hits, false, !!s.rev, s.floods);
    }
    // The Long Glass: while it is still my turn, the patch I looked at shows the enemy ships in it.
    const peeks = v.pub.sides[v.me].peeks || [];
    const look = v.pub.phase === 'battle' && v.pub.current === v.me ? peeks.filter((q) => q.round === v.pub.round).slice(-1)[0] : undefined;
    this.seas.enemy.setPeek(look ? { x: look.x, y: look.y } : null, this.time);
    if (look) {
      const a = cellCenter({ side: 'enemy', x: look.x, y: look.y }), clip = new THREE.Vector4(a.x - 0.5, a.z - 0.5, a.x + 1.5, a.z + 1.5);
      for (const s of look.ships) {
        const key = `p${s.kind}:${s.x},${s.y}`, fresh = !this.ships.has(key), o = this.ship(key, s.kind, s.len, 'enemy');
        seen.add(key);
        // Its shadow and funnel smoke would give away the rest of the ship outside the glass.
        if (!o.peek) o.root.traverse((c) => { c.castShadow = false; });
        o.peek = true;
        this.aim(o, s);
        for (const m of o.model.mats) m.uniforms.uClip.value.copy(clip);
        // The ship rises into view a moment after the glass clears.
        if (fresh) { o.root.visible = false; setTimeout(() => { o.root.visible = true; }, 650); }
      }
    }
    for (const [key, o] of this.ships) if (!seen.has(key)) { this.shipsGroup.remove(o.root); this.ships.delete(key); }

    for (const c of this.marks.children) { const i = this.flames.indexOf(c); if (i >= 0) this.flames.splice(i, 1); }
    for (const c of this.marks.children) if (c.userData.drape) { (c as THREE.Mesh).geometry.dispose(); ((c as THREE.Mesh).material as THREE.Material).dispose(); }
    this.marks.clear(); this.puffs = []; this.glints = []; this.embers0 = []; this.wells = [];
    this.drawSide(v.pub.sides[v.me], 'own', v.pub.round, v.fogs);
    this.drawSide(v.pub.sides[foe], 'enemy', v.pub.round);
    // The Kraken, the storm and the maelstrom.
    const k = v.pub.kraken, kSide: Side | null = k ? (k.side === v.me ? 'own' : 'enemy') : null;
    // (While it is taking a ship it stays, whatever the battle says: the view catches up afterwards.)
    if (!this.feasting) this.kraken.setZone(k && kSide ? cellCenter({ side: kSide, x: k.x, y: k.y }) : null);
    this.seas.own.night = kSide === 'own' ? 1 : 0; this.seas.enemy.night = kSide === 'enemy' ? 1 : 0;
    if (k && kSide) this.strip(kSide, k.x - 1, k.y - 1, 3, 3, C.wax, 0.3);
    const st = v.pub.storm;
    this.stormy = !!st && v.pub.phase === 'battle';
    this.weather.setCharts(origin.own, origin.enemy);
    this.weather.setStorm(this.stormy ? st!.row : null, st?.rows ?? 3);
    this.weather.setWind(v.pub.wind ?? 0);
    for (const sd of ['own', 'enemy'] as const) this.seas[sd].setWind(v.pub.wind ?? 0);
    this.rain(this.stormy);
    this.ambience(v.pub.phase !== 'over');
    for (const side of ['own', 'enemy'] as Side[]) {
      this.seas[side].setStorm(st ? st.row : null, st?.rows ?? 3);
      const left = maelstromIn(v.pub);
      this.seas[side].setRing(v.pub.ring, left === 1 ? v.pub.ring + 1 : 0);
      // Low cloud over the front, sized to it: a single row gets a thin band. Seen from above at a slant, a cloud
      // shows over squares further off than the ones under it, so each is set nearer by its height.
      if (st) for (let i = 0; i < 9; i++) {
        const rows = st.rows ?? 3, k = 0.45 + 0.55 * Math.min(1, rows / 3);
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, color: 0x241d14, transparent: true, opacity: 0.45 + 0.25 * k, depthWrite: false }));
        s.scale.set(4.2 * k + 0.8, 3.2 * k * Math.min(1, rows / 3 + 0.1), 1);
        const y = 0.9 + (i % 3) * 0.15 * k;
        const base = new THREE.Vector3(origin[side].x + 0.8 + i * (N - 1.6) / 8, y, origin[side].z + st.row + rows / 2 + ((i % 2) - 0.5) * 0.3 * rows + y * this.dir.z / this.dir.y);
        s.position.copy(base);
        this.marks.add(s);
        this.puffs.push({ s, base, ph: i * 2.3 + (side === 'own' ? 0 : 4), dz: 0.12 * rows });
      }
    }
    if (v.convoy) {
      const side = v.convoy.side, adm = v.pub.sides[side === 'own' ? v.me : foe], mineToHide = side === 'own';
      this.strip(side, 0, 0, 1, N, 0xffffff, 0.5, BANNERS.colony);
      this.strip(side, N - 1, 0, 1, N, C.amber, 0.22);
      this.strip(side, N - 1, 0, 1, N, 0xffffff, 0.6, BANNERS.home);
      if (v.convoy.zone) this.strip(side, 0, 0, START_COLS, N, C.amber, 0.2);
      for (const w of adm.wakes) this.strip(side, 0, w.y, N, 1, mineToHide ? C.wax : 0xfff4d6, Math.max(0.12, 0.42 - (v.pub.round - w.round) * 0.15));
      const rk = v.pub.reckon;
      if (rk && v.pub.round - rk.round <= 1) this.strip(side, rk.col, 0, 1, N, mineToHide ? C.wax : C.amber, 0.4);
    }
    this.syncGhosts(v.ghosts || []);
    for (const t of v.pub.treasures) {
      // Treasure is each captain's own business: the enemy's is never drawn.
      if (t.side !== v.me) continue;
      const theirs = false;
      const at = cellCenter({ side: theirs ? 'enemy' : 'own', x: t.x, y: t.y });
      const g = new THREE.Group(), inner = treasureModel(t.kind, theirs);
      g.add(inner);
      g.userData.inner = inner; g.userData.spin = t.kind === 'seal' ? 0 : 0.12;
      if (t.kind === 'seal' && !theirs) {
        // A covenant seal calls attention to itself: a slow red-gold glow on the water beneath it.
        const glow = new THREE.Mesh(G.glow, new THREE.MeshBasicMaterial({ map: glowTex, color: 0xff7a40, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }));
        glow.rotation.x = -Math.PI / 2; glow.position.y = 0.01;
        g.add(glow); g.userData.glow = glow;
      }
      g.scale.setScalar(theirs ? 1.05 : 1.4);
      g.position.set(at.x, 0.06, at.z);
      this.marks.add(g);
      this.glints.push(g);
    }
  }

  /** Translucent ships showing where a turn would leave her, each with an arc from the present bow. */
  private syncGhosts(list: Ghost[]) {
    const key = JSON.stringify(list);
    if (key === this.ghostKey) return;
    this.ghostKey = key;
    this.ghosts.traverse((o) => { if (o.userData.own) (o as THREE.Mesh).geometry.dispose(); });
    this.ghosts.clear();
    for (const gh of list) {
      const color = gh.state === 'bad' ? C.wax : C.amber, alpha = gh.state === 'hot' ? 0.8 : gh.state === 'idle' ? 0.5 : 0.35;
      const model = buildShip(gh.kind, gh.len), root = new THREE.Group();
      for (const m of model.mats) { m.uniforms.uTint.value.setHex(color); m.uniforms.uTintAmt.value = gh.state === 'bad' ? 0.75 : 0.3; m.uniforms.uAlpha.value = gh.state === 'bad' ? 0.45 : 0.78; m.transparent = true; m.depthWrite = false; }
      model.body.traverse((n) => {
        n.castShadow = false;
        const lm = (n as THREE.LineSegments).material as THREE.LineBasicMaterial;
        if ((n as THREE.LineSegments).isLineSegments) { (n as THREE.LineSegments).material = new THREE.LineBasicMaterial({ color, transparent: true, opacity: alpha }); void lm; }
      });
      for (const c of model.crates) c.visible = false;
      if (gh.ship) root.add(model.body);
      const cs = shipCells(gh), a = cellCenter({ side: 'own', x: cs[0][0], y: cs[0][1] }), b = cellCenter({ side: 'own', x: cs[cs.length - 1][0], y: cs[cs.length - 1][1] });
      root.position.copy(a).add(b).multiplyScalar(0.5);
      root.rotation.y = [0, -Math.PI / 2, Math.PI, Math.PI / 2][headingOf(gh)];
      root.userData.y0 = 0.12;
      this.ghosts.add(root);
      if (gh.arrow === false) continue;
      // The sweep of the bow, as an arc with an arrowhead.
      const bow = gh.rev ? cs[0] : cs[cs.length - 1];
      // The arrowhead stands at least a square and a half out from the pivot, so a small ship's choices are as easy to see and hit as a big one's.
      const pv = cellCenter({ side: 'own', x: gh.pivot[0], y: gh.pivot[1] }), bowAt = cellCenter({ side: 'own', x: bow[0], y: bow[1] });
      const way = bowAt.clone().sub(pv).setY(0).normalize(), far = Math.max(1.5, bowAt.distanceTo(pv));
      const p0 = cellCenter({ side: 'own', x: gh.from[0], y: gh.from[1] }), p2 = pv.clone().addScaledVector(way, far);
      const ahead = p0.clone().sub(pv).setY(0), span = Math.max(far, ahead.length(), 1.5);
      if (ahead.length() < 1.5) p0.copy(pv).addScaledVector(ahead.lengthSq() ? ahead.normalize() : way.clone().negate(), 1.5);
      // Bulge the arc outward, away from the pivot, like the sweep of the bow.
      const p1 = pv.clone().addScaledVector(p0.clone().sub(pv).setY(0).normalize().add(way), span * 0.95);
      const curve = new THREE.QuadraticBezierCurve3(p0.setY(1.0), p1.setY(1.0), p2.setY(1.0));
      // Bright enough to glow: these are the things to click.
      const glow = gh.state === 'bad' ? new THREE.Color(0.75, 0.16, 0.08) : gh.state === 'hot' ? new THREE.Color(2.6, 1.7, 0.4) : new THREE.Color(1.25, 0.85, 0.22);
      const mat = new THREE.MeshBasicMaterial({ color: glow, transparent: true, opacity: gh.state === 'idle' ? 0.85 : 1, depthWrite: false });
      const arc = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, gh.state === 'hot' ? 0.07 : 0.045, 6), mat);
      // A bold arrowhead on the square the bow would point from, aimed the way she would head.
      const head = new THREE.Mesh(new THREE.ConeGeometry(gh.state === 'hot' ? 0.5 : 0.4, gh.state === 'hot' ? 1.05 : 0.85, 12), mat);
      head.position.copy(p2).addScaledVector(way, 0.3);
      head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way);
      arc.userData.own = head.userData.own = true; // made for this one: freed with it
      const arrow = new THREE.Group();
      arrow.add(arc, head);
      arrow.userData.y0 = 0;
      this.ghosts.add(arrow);
    }
  }

  /** Tint squares: drawn by the sea shader itself, so they ride the swell and are never hidden by it. */
  setHighlights(list: Highlight[]) {
    for (const side of ['own', 'enemy'] as Side[]) this.seas[side].setHighlights(list.filter((h) => h.side === side).map((h) => ({ x: h.x, y: h.y, color: h.color, opacity: h.opacity ?? 0.45 })));
  }

  /* ---------- effects ---------- */
  /** Fire a shot at a cell and play out how it lands. Resolves on impact. */
  shot(target: Cell, outcome: ShotOutcome, skip?: [number, number]): Promise<void> {
    const to = cellCenter(target);
    const doomed = outcome === 'sunk' ? this.doomedAt(target) : null;
    let from: THREE.Vector3;
    const guns = [...this.ships.values()].filter((o) => o.side === 'own' && o.state === 'afloat');
    const armed = guns.filter((o) => o.model.gun);
    if (target.side === 'enemy' && armed.length) {
      // One of the armed ships swings her deck gun onto the target and fires from its muzzle.
      const g = armed[Math.floor(Math.random() * armed.length)];
      const shot = this.layGun(g, to).then(() => this.fly(g.model.gun!.muzzle.getWorldPosition(new THREE.Vector3()), to, target, outcome, g, doomed, skip)).finally(() => { g.laying = false; });
      return this.watchSinking(shot, doomed);
    }
    if (target.side === 'enemy' && guns.length) {
      const g = guns[Math.floor(Math.random() * guns.length)];
      from = g.root.position.clone().setY(0.6);
      this.fx.muzzle(from);
      this.seas.own.bump(Math.floor(from.x - origin.own.x), Math.floor(from.z - origin.own.z), 0.25);
    } else {
      // The enemy's guns stay hidden: shots arrive from beyond their chart.
      const c = cellCenter({ side: 'enemy', x: 2 + Math.random() * (N - 4), y: 2 + Math.random() * (N - 4) });
      from = c.setY(0.6);
    }
    const shot = this.fly(from, to, target, outcome, undefined, doomed, skip);
    return this.watchSinking(shot, doomed);
  }

  /** In the old style, the enemy ship this shot sinks is watched close up: the camera moves in while the ball flies, holds on the
   *  blast and the sinking, then goes back. The shot is done once the view is the player's again. */
  private watchSinking(shot: Promise<void>, doomed: ShipObj | null): Promise<void> {
    if (!doomed || (doomed.side !== 'enemy' && !this.staged(doomed))) return shot;
    // The view stays put: the shot is done once the worst is over.
    if (this.staged(doomed)) return shot.then(() => new Promise((done) => setTimeout(done, BLAST.style >= 2 ? 4300 : 2900)));
    const look = this.closeUp(doomed.pos, 0.9, 0.9 + BLAST.sinkDelay + SINKING[doomed.kind].dur * 0.75);
    return Promise.all([shot, look]).then(() => undefined);
  }

  /**
   * The ship the ball now flying will sink. An enemy ship is unseen until then: she is made now, invisible, to fade
   * in from nothing as the ball comes. Mine is already there.
   */
  private doomedAt(target: Cell, abyss = false): ShipObj | null {
    const v = this.last;
    if (!v) return null;
    if (target.side === 'own') {
      // Another ship may lie in the same square, long sunk: the one going down now is the one still afloat.
      const at = v.ships.filter((x) => shipCells(x).some(([a, b]) => a === target.x && b === target.y)).map((x) => this.ships.get('o' + x.id)).filter((o) => !!o);
      const own = at.find((o) => !this.gone(o)) ?? at[0] ?? null;
      if (own && !abyss && !this.gone(own)) this.fate(own);
      return own;
    }
    // The last one lost there: an older wreck may lie under the same square.
    const s = v.pub.sides[(1 - v.me) as 0 | 1].sunk.filter((x) => shipCells(x).some(([a, b]) => a === target.x && b === target.y)).pop();
    if (!s) return null;
    const key = `e${s.kind}:${s.x},${s.y}`, had = this.ships.has(key), o = this.ship(key, s.kind, s.len, 'enemy');
    if (o.state !== 'afloat') return o;
    this.aim(o, s);
    if (!abyss) this.fate(o);
    if (!had) {
      o.revealing = true; this.setReveal(o, 0);
      // Build her shaders now, shadow pass included, while the ball is only leaving the gun: compiled later, the
      // moment she turns solid, the picture would hang just before the blow lands and the blow would come late.
      o.root.traverse((c) => { c.castShadow = true; });
      try { this.renderer.compile(this.scene, this.camera); } catch { /* the first frame compiles her instead */ }
      o.root.traverse((c) => { c.castShadow = false; });
    }
    return o;
  }
  /** Choose which of the great ends she is to have, never the last one again. */
  private fate(o: ShipObj) {
    if (!this.staged(o) || BLAST.style < 2 || o.end) return;
    const others = ENDS.filter((e) => e !== this.lastEnd);
    o.end = this.lastEnd = BLAST.style === 2 ? others[Math.floor(Math.random() * others.length)] : ENDS[BLAST.style - 3];
    if (o.end === 'split') this.double(o);
  }
  /** To break in two she needs a second copy of herself; only the prepared models know where amidships is. */
  private double(o: ShipObj) {
    if (o.half || (o.model.mats[0].uniforms.uToRoot.value as THREE.Matrix4).equals(new THREE.Matrix4())) return;
    const model = buildShip(o.kind, o.len), tilt = new THREE.Group();
    tilt.add(model.body); tilt.visible = false; o.root.add(tilt); o.half = { tilt, model };
  }
  private setReveal(o: ShipObj, k: number) { for (const m of o.model.mats) m.uniforms.uReveal.value = k; o.root.traverse((c) => { c.castShadow = k >= 1; }); }
  /** The blow that sinks her lands: no ordinary burst, her magazine goes up and down she goes. */
  private sinkNow(o: ShipObj) {
    if (o.revealing) { o.revealing = false; this.setReveal(o, 1); }
    if (o.state !== 'afloat') return;
    o.handled = true;
    this.spectacle(o, o.pos, this.staged(o) ? 4.2 : 2);
    if (this.staged(o)) { if (o.end === 'thrown') this.thrown(o); else if (o.end === 'powder') this.powder(o); else if (o.end) this.cataclysm(o); else this.chain(o); return; }
    const go = () => { if (o.state !== 'afloat') return; o.state = 'sinking'; this.sound('sink'); if (SINKING[o.kind].steam) this.sound('steam'); };
    const boom = () => this.magazine(o.pos.clone(), o.side, o.len);
    if (BLAST.delay > 0) setTimeout(boom, BLAST.delay * 1000); else boom();
    if (BLAST.sinkDelay > 0) setTimeout(go, BLAST.sinkDelay * 1000); else go();
  }

  /** Whether this ship goes in one of the great ways (theirs and mine alike, but not when motion is to be kept down). */
  private staged(_o: ShipObj) { return !calm && BLAST.style > 0; }
  private beat(after: number, run: () => void) { this.beats.push({ at: performance.now() + after * 1000, run }); this.beats.sort((a, b) => a.at - b.at); }
  /** A point along her hull (−0.5 stern … 0.5 bow), `y` above the water. */
  private along(o: ShipObj, k: number, y: number) { const a = o.yaw; return new THREE.Vector3(o.pos.x + Math.cos(a) * k * o.len, y, o.pos.z - Math.sin(a) * k * o.len); }
  private goDown(o: ShipObj) { if (o.state !== 'afloat') return; o.charge = 0; o.state = 'sinking'; this.sound('sink'); if (SINKING[o.kind].steam) this.sound('steam'); }
  /** The sea thrown up in a wall round the ship. */
  private heave(o: ShipObj, n: number, k: number) {
    for (let i = 0; i < n; i++) this.fx.curtain(this.along(o, Math.random() - 0.5, 0.1), k);
    const cx = Math.floor(o.pos.x - origin[o.side].x), cz = Math.floor(o.pos.z - origin[o.side].z);
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.hypot(dx, dy); if (d <= 4.3 && inBoard(cx + dx, cz + dy)) this.seas[o.side].bump(cx + dx, cz + dy, 0.17 * (1 - d / 5)); }
  }

  /** One way she goes: fire runs from one end of her to the other, gun deck by gun deck, until the magazine goes. */
  private chain(o: ShipObj) {
    const f = this.finale, k = 0.8 + o.len * 0.12, n = Math.min(5, Math.max(3, o.len)), from = Math.random() < 0.5 ? 1 : -1;
    this.sound('strike'); this.shake(0.25);
    this.fx.explosion(this.along(o, 0, 0.45));
    let at = 0.16;
    for (let i = 0; i < n; i++) {
      const where = from * (i / (n - 1) - 0.5) * 0.85, last = i === n - 1;
      this.beat(at, () => {
        const p = this.along(o, where, 0.5);
        f.ball(p, 0.75 + i * 0.12, 0.8, { rise: 0.9 }); f.light(p, 4.5, 0.7, 0.35);
        this.fx.explosion(p); this.shake(0.22 + i * 0.05); this.sound('salvo');
      });
      at += last ? 0.3 : 0.17 - i * 0.012;
    }
    this.beat(at, () => {
      this.sound('greatblast');
      f.burst(0.6); f.ring(o.pos, 9 + o.len * 0.5, 1.5);
      const c = this.along(o, 0, 0.7);
      f.light(c, 13, 1.3, 0.8);
      f.ball(c, 2.5 * k, 1.5, { rise: 0.7 });
      for (let i = 0; i < 4; i++) f.ball(this.along(o, (i - 1.5) * 0.3, 0.6 + Math.random() * 0.5), (1.3 + Math.random() * 0.5) * k, 1.5 + Math.random() * 0.6, { wait: 0.03 + i * 0.04, rise: 1.3, soot: 0.3 });
      this.heave(o, 90, k); this.magazine(o.pos.clone(), o.side, o.len, 1.7);
      this.hitStop = 0.09; this.shake(1.1);
      this.goDown(o);
    });
  }

  /** The other: the light goes, she glows from within, time drags; then she bursts and breaks in two. */
  private cataclysm(o: ShipObj) {
    const f = this.finale, k = 0.85 + o.len * 0.13, fuse = 0.95;
    this.sound('strike'); this.shake(0.3);
    this.fx.explosion(this.along(o, 0, 0.45));
    this.beat(0.12, () => { this.sound('fuse'); f.shade(0.8, 5); this.tempo = 0.35; });
    for (let i = 0; i < 7; i++) this.beat(0.12 + (i + 1) * fuse / 8, () => {
      o.charge = ((i + 1) / 7) ** 1.4;
      const p = this.along(o, (Math.random() - 0.5) * 0.8, 0.45);
      f.light(o.pos, 3 + i * 0.6, 0.15 + i * 0.12, 0.5);
      this.fx.embers(p, 5 + i * 2, 1); f.ball(p, 0.3 + i * 0.05, 0.35, { rise: 1.5 });
    });
    this.beat(0.12 + fuse, () => {
      this.sound('cataclysm');
      this.tempo = 0.5;
      f.burst(1.15); f.shade(0.62, 14);
      f.ring(o.pos, 17, 2.1); f.light(o.pos, 19, 1.9, 1.1);
      const c = this.along(o, 0, 0.8);
      f.ball(c, 3 * k, 1.7, { rise: 0.8 });
      // The pillar: billow upon billow, and the crown that opens at the top of it.
      for (let i = 0; i < 6; i++) f.ball(this.along(o, (Math.random() - 0.5) * 0.12, 1.0 + i * 0.8), (1.5 + i * 0.13) * k, 1.9 + i * 0.12, { wait: 0.03 + i * 0.05, rise: 1.6, soot: 0.15 });
      for (let i = 0; i < 6; i++) { const a = i * 1.047; f.ball(c.clone().add(new THREE.Vector3(Math.cos(a) * 1.5 * k, 4.6, Math.sin(a) * 1.2 * k)), 1.6 * k, 2.4, { wait: 0.36 + i * 0.03, rise: 0.75, soot: 0.3 }); }
      this.heave(o, 170, k * 1.25); this.magazine(o.pos.clone(), o.side, o.len, 2.6);
      this.fx.embers(c, 130, 3.4);
      this.hitStop = 0.14; this.shake(1.7);
      this.snap(o); this.goDown(o);
    });
    this.beat(0.12 + fuse + 0.45, () => { f.ring(o.pos, 11, 1.8); this.tempo = 1; f.shade(0.35, 2); this.shake(0.7); });
    // The two halves go on burning, and what powder is left goes up in them.
    for (const [w, x] of [[1.0, -0.36], [1.35, 0.33], [1.8, -0.28]]) this.beat(0.12 + fuse + w, () => {
      const p = this.along(o, x, 0.5);
      f.ball(p, 1.1, 1.1, { rise: 1.1, soot: 0.2 }); f.light(o.pos, 9, 0.8, 0.5); this.fx.explosion(p); this.shake(0.3); this.sound('salvo');
    });
    this.beat(0.12 + fuse + 2.0, () => f.shade(0, 1.6));
    this.beat(0.12 + fuse + SINKING[o.kind].dur * 0.82, () => { this.sound('gulp'); this.heave(o, 60, 0.8); f.ring(o.pos, 5, 1.3); });
  }
  /** Another: the sea swells and glows green beneath her, bursts, and throws her into the air. The rest follows her
   *  flight (see aloft). */
  private thrown(o: ShipObj) {
    const f = this.finale, k = 0.85 + o.len * 0.11, fuse = 0.95, sea: [number, number, number] = [0.16, 0.85, 0.62];
    this.sound('strike'); this.shake(0.25);
    this.fx.explosion(this.along(o, 0, 0.45));
    this.beat(0.12, () => { this.sound('deep'); f.shade(0.78, 5); this.tempo = 0.4; });
    for (let i = 0; i < 7; i++) this.beat(0.12 + (i + 1) * fuse / 8, () => {
      f.light(o.pos, 2.5 + i * 0.8, 0.25 + i * 0.16, 0.6, sea);
      for (let j = 0; j < 3 + i; j++) this.fx.splashSmall(this.along(o, Math.random() - 0.5, 0.1).add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0, (Math.random() - 0.5) * 1.2)));
      this.shake(0.05 + i * 0.03);
    });
    this.beat(0.12 + fuse, () => {
      this.sound('geyser');
      this.tempo = 0.75;
      f.burst(0.5); f.shade(0.35, 10); f.light(o.pos, 17, 1.1, 0.7, sea);
      f.ring(o.pos, 14, 2);
      // The column, thick at the foot and thrown higher in the middle, with a skirt that falls back all round.
      for (let i = 0; i < 6; i++) f.ball(this.along(o, (Math.random() - 0.5) * 0.15, 0.4 + i * 0.35), (1.7 - i * 0.14) * k, 1.15 + i * 0.05, { wait: i * 0.03, rise: 2 + i * 0.75, fall: 6, water: true });
      for (let i = 0; i < 9; i++) { const a = i * 0.698; f.ball(o.pos.clone().add(new THREE.Vector3(Math.cos(a) * (o.len * 0.35 + 0.5), 0.3, Math.sin(a) * (o.len * 0.35 + 0.5))), 0.95 * k, 1.05, { wait: 0.04 + Math.random() * 0.08, rise: 2.2, fall: 4.5, water: true }); }
      this.heave(o, 200, k * 1.35);
      this.hitStop = 0.1; this.shake(1.3);
      o.flight = { t0: this.time, step: 0 };
      this.goDown(o);
    });
    this.beat(0.12 + fuse + 2.6, () => { f.shade(0, 1.6); this.tempo = 1; });
  }
  /** Her flight: up on the column, over on her back, her magazine going at the top of it, and down into the sea. */
  private aloft(o: ShipObj, fl: { t0: number; step: number }, sea: number) {
    const f = this.finale, k = 0.85 + o.len * 0.11, up = 1.5, a = (this.time - fl.t0) / up, e = Math.min(1, a), turn = e * e * (3 - 2 * e);
    // Over on her back she floats keel up a moment, then slides under.
    const landed = Math.max(0, (a - 1) * up / Math.max(0.6, SINKING[o.kind].dur - up)), down = Math.min(1, landed) ** 1.6;
    o.tilt.position.set(0, a < 1 ? 4 * 5.4 * e * (1 - e) + 0.2 : sea + 0.2 + 0.18 * Math.sin(Math.min(1, landed * 4) * Math.PI) - 1.5 * down, 0);
    o.tilt.rotation.set(turn * 2.9, 0, 0.75 * Math.sin(e * Math.PI * 1.15) + 0.35 * down);
    for (const m of o.model.mats) { m.uniforms.uTint.value.setHex(0x17120b); m.uniforms.uTintAmt.value = fl.step ? 0.6 : 0.1; }
    if (fl.step === 0 && a >= 0.45) {
      fl.step = 1;
      const p = o.tilt.localToWorld(new THREE.Vector3(0, 0.2, 0));
      this.sound('greatblast');
      f.burst(0.6); f.light(o.pos, 15, 1.6, 0.8);
      f.ball(p, 2.3 * k, 1.4, { rise: 0.5 });
      for (let i = 0; i < 5; i++) f.ball(p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2 * k, (Math.random() - 0.3) * 1.4, (Math.random() - 0.5) * 1.6 * k)), (1 + Math.random() * 0.5) * k, 1.4 + Math.random() * 0.6, { wait: 0.04 + i * 0.05, rise: 0.8, soot: 0.35 });
      this.fx.embers(p, 110, 3); this.magazine(o.pos.clone().setY(p.y), o.side, o.len, 2);
      o.model.sails.visible = false;
      this.hitStop = 0.1; this.shake(1.2);
    }
    if (fl.step === 1 && a >= 1) {
      fl.step = 2;
      this.sound('gulp'); this.shake(0.8); f.ring(o.pos, 10, 1.7);
      for (let i = 0; i < 7; i++) f.ball(this.along(o, i / 6 - 0.5, 0.3).add(new THREE.Vector3(0, 0, i % 2 ? 0.7 : -0.6)), 1.05 * k, 1.1, { wait: Math.random() * 0.06, rise: 2.8, fall: 5, water: true });
      this.heave(o, 110, k);
    }
  }

  /** The third: fire runs along her as if someone had laid a train of powder, there and back, quicker and quicker;
   *  silence; then everything at once, and the sea itself is left burning round her. */
  private powder(o: ShipObj) {
    const f = this.finale, k = 0.85 + o.len * 0.12, from = Math.random() < 0.5 ? 1 : -1, n = 8;
    this.sound('strike'); this.sound('hush'); this.shake(0.25);
    this.fx.explosion(this.along(o, 0, 0.45)); f.shade(0.72, 7);
    let at = 0.3;
    for (let i = 0; i < n; i++) {
      // Out along her, then back over the same decks.
      const w = i < 5 ? i / 4 : 1 - (i - 4) / 4, where = from * (w - 0.5) * 0.9;
      this.beat(at, () => {
        const p = this.along(o, where, 0.5);
        f.ball(p, 0.7 + i * 0.09, 0.9, { rise: 1.2 }); f.light(p, 5 + i * 0.5, 0.6 + i * 0.08, 0.35);
        this.fx.explosion(p); this.fx.embers(p, 8, 1.3); this.shake(0.2 + i * 0.04); this.sound('salvo');
        o.charge = (i + 1) / n * 0.8;
      });
      at += Math.max(0.075, 0.19 * 0.84 ** i);
    }
    // The held breath.
    this.beat(at + 0.05, () => { f.shade(0.9, 12); this.tempo = 0.25; });
    at += 0.45;
    this.beat(at, () => {
      this.sound('cataclysm');
      this.tempo = 0.6;
      f.burst(1); f.shade(0.55, 14);
      f.ring(o.pos, 15, 1.9); f.light(o.pos, 18, 1.9, 1.5);
      const c = this.along(o, 0, 0.6);
      f.ball(c, 2.6 * k, 1.5, { rise: 0.9 });
      // Not a pillar but a wall of flame thrown outwards along the water.
      for (let i = 0; i < 12; i++) { const a = i * 0.5236, r = o.len * 0.3 + 1.1; f.ball(o.pos.clone().add(new THREE.Vector3(Math.cos(a) * r, 0.5, Math.sin(a) * r)), (1.15 + Math.random() * 0.35) * k, 1.3 + Math.random() * 0.5, { wait: 0.08 + Math.random() * 0.1, rise: 0.9, soot: 0.1 }); }
      this.heave(o, 80, k); this.magazine(o.pos.clone(), o.side, o.len, 2.4); this.fx.embers(c, 130, 3.4);
      this.hitStop = 0.13; this.shake(1.6);
      this.goDown(o);
    });
    this.beat(at + 0.45, () => { this.tempo = 1; f.shade(0.45, 3); });
    // Burning wreckage: tongues of fire on the water, thinning out.
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * 6.28, r = 1.3 + Math.random() * (1.6 + o.len * 0.35), spot = o.pos.clone().add(new THREE.Vector3(Math.cos(a) * r, 0.25, Math.sin(a) * r));
      this.beat(at + 0.6 + i * 0.1, () => { f.ball(spot, (0.75 - i * 0.015) * (0.8 + Math.random() * 0.5), 0.9, { rise: 0.9, soot: 0.1 }); f.light(o.pos, 9, 0.75 - i * 0.02, 0.5); });
    }
    for (const w of [0.95, 1.5]) this.beat(at + w, () => { const p = this.along(o, Math.random() * 0.8 - 0.4, 0.4); f.ball(p, 1.2, 1, { rise: 1.1, soot: 0.2 }); this.fx.explosion(p); this.shake(0.3); this.sound('salvo'); });
    this.beat(at + 2.4, () => f.shade(0, 1.4));
    this.beat(at + SINKING[o.kind].dur * 0.85, () => { this.sound('gulp'); this.heave(o, 50, 0.7); f.ring(o.pos, 5, 1.3); });
  }

  /** Break her in two: a second copy of her keeps the bow, the first the stern. */
  private snap(o: ShipObj, burning = 1) {
    // What was wrong with her whole (flames, water pouring out) no longer has a place on the halves.
    o.decor.visible = false; o.fires = []; for (const l of o.leaks) o.root.remove(l.foam); o.leaks = [];
    if (!o.half || o.half.tilt.visible) return;
    o.half.tilt.visible = true;
    for (const m of o.model.mats) m.uniforms.uCut.value.set(-1, burning);
    for (const m of o.half.model.mats) m.uniforms.uCut.value.set(1, burning);
  }
  /** The two halves: thrown up and apart, then the break fills first and her ends rise as they slide under. */
  private broken(o: ShipObj, u: number, sea: number) {
    if (!o.half!.tilt.visible) return;
    const ss = (a: number, b: number) => { const x = Math.max(0, Math.min(1, (u - a) / (b - a))); return x * x * (3 - 2 * x); };
    const hop = Math.sin(Math.min(1, u / 0.16) * Math.PI) * 0.5, tip = 0.22 * ss(0, 0.1) + 0.95 * ss(0.12, 0.75), apart = 0.05 * o.len * ss(0, 0.4), down = ss(0.35, 1) ** 1.3;
    for (const s of [-1, 1]) {
      const g = s < 0 ? o.tilt : o.half!.tilt, late = s < 0 ? 1 : 0.88;
      g.position.set(s * apart, sea * (1 - down) + hop - (o.len * 0.42 + 0.7) * down * late, 0);
      g.rotation.set(s * 0.35 * ss(0.05, 0.6), 0, s * tip * late);
    }
    for (const m of [...o.model.mats, ...o.half!.model.mats]) { m.uniforms.uCut.value.y = 2 * (1 - ss(0.3, 0.8)); m.uniforms.uTint.value.setHex(0x17120b); m.uniforms.uTintAmt.value = 0.35 + 0.3 * down; }
    if (u > 0.7) o.half!.model.sails.visible = o.model.sails.visible = false;
  }

  /** Turn a ship's deck gun towards a point; resolves once it is laid. */
  private layGun(o: ShipObj, to: THREE.Vector3): Promise<void> {
    const { pivot } = o.model.gun!;
    o.laying = true;
    o.tilt.updateMatrixWorld(true);
    const local = pivot.parent!.worldToLocal(to.clone());
    const want = Math.atan2(-(local.z - pivot.position.z), local.x - pivot.position.x);
    const start = pivot.rotation.y, delta = Math.atan2(Math.sin(want - start), Math.cos(want - start));
    const dur = calm ? 0 : 140 + Math.abs(delta) * 220, t0 = performance.now();
    return new Promise((res) => {
      const step = () => {
        const u = dur ? Math.min(1, (performance.now() - t0) / dur) : 1, e = u * u * (3 - 2 * u);
        pivot.rotation.y = start + delta * e;
        if (u < 1) requestAnimationFrame(step); else res();
      };
      step();
    });
  }

  /** The ball's flight and what it does where it lands. */
  private fly(from: THREE.Vector3, to: THREE.Vector3, target: Cell, outcome: ShotOutcome, gunner?: ShipObj, doomed: ShipObj | null = null, skip?: [number, number]): Promise<void> {
    if (gunner) {
      const { barrel } = gunner.model.gun!;
      this.fx.muzzle(from);
      this.seas.own.bump(Math.floor(from.x - origin.own.x), Math.floor(from.z - origin.own.z), 0.25);
      // Recoil: the barrel kicks back along its bore and eases forward again.
      if (!calm) {
        const t0 = performance.now();
        const kick = () => { const u = (performance.now() - t0) / 450; barrel.position.x = -0.012 * Math.max(0, u < 0.15 ? u / 0.15 : 1 - (u - 0.15) / 0.85); if (u < 1) requestAnimationFrame(kick); else barrel.position.x = 0; };
        kick();
      }
    }
    this.sound('cannon');
    setTimeout(() => this.sound('whistle'), 180);
    const ball = new THREE.Mesh(G.ball, M.ball);
    this.misc.add(ball);
    const t0 = performance.now(), dur = 560 + from.distanceTo(to) * 9, arc = 3 + from.distanceTo(to) * 0.18;
    return new Promise((res) => {
      const step = () => {
        const u = Math.min(1, (performance.now() - t0) / dur);
        ball.position.lerpVectors(from, to, u);
        ball.position.y += Math.sin(u * Math.PI) * arc;
        this.fx.trail(ball.position);
        // The ship the ball will sink rises out of nothing as it comes, whole by the time it lands.
        if (doomed?.revealing) this.setReveal(doomed, Math.min(1, u / 0.85));
        if (u < 1) { requestAnimationFrame(step); return; }
        this.misc.remove(ball);
        if (doomed) {
          this.seas[target.side].bump(target.x, target.y, 1);
          // The ball is heard striking an enemy ship as it lands (her killing blow had no sound of its own, only
          // the magazine's low rumble, lost under the close-up); the rumble follows from sinkNow.
          if (doomed.side === 'enemy' && !this.staged(doomed)) this.sound('hit');
          this.sinkNow(doomed);
        }
        else this.impact(target, outcome);
        if (skip) void this.glance(target, skip).then(res); else res();
      };
      step();
    });
  }

  /** A ball turned aside by iron: it leaps off, red hot and tumbling, skips once on the sea and goes under. */
  private glance(from: Cell, skip: [number, number]): Promise<void> {
    const a = cellCenter(from).setY(0.55), to: Cell = { side: from.side, x: skip[0], y: skip[1] }, b = cellCenter(to).setY(0.1), f = this.finale;
    const way = b.clone().sub(a).setY(0), mid = a.clone().addScaledVector(way, 0.74).setY(0.12);
    this.fx.glance(a, way.clone().normalize());
    f.ring(a, 2.6, 0.7); f.light(a, 3.4, 0.9, 0.35);
    if (!calm) this.hitStop = 0.08;
    const ball = new THREE.Mesh(G.ball, new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 1.5, 0.35) })), hot = new THREE.Color(3.4, 1.5, 0.35), cold = new THREE.Color(0.05, 0.035, 0.025);
    ball.scale.setScalar(1.6); this.misc.add(ball);
    const t0 = performance.now(), D1 = 820, D2 = 300;
    let skipped = false;
    setTimeout(() => this.sound('whistle'), 60);
    return new Promise((res) => {
      const step = () => {
        const ms = performance.now() - t0, u = Math.min(1, ms / D1), v = Math.max(0, Math.min(1, (ms - D1) / D2));
        if (v <= 0) { ball.position.lerpVectors(a, mid, u); ball.position.y += Math.sin(u * Math.PI) * 2.7; }
        else {
          if (!skipped) { skipped = true; this.fx.splashSmall(mid); this.seas[from.side].bump(Math.floor(mid.x - origin[from.side].x), Math.floor(mid.z - origin[from.side].z), 0.5); this.sound('splash'); }
          ball.position.lerpVectors(mid, b, v); ball.position.y += Math.sin(v * Math.PI) * 0.55;
        }
        (ball.material as THREE.MeshBasicMaterial).color.lerpColors(hot, cold, Math.min(1, ms / (D1 + D2)));
        if (u < 0.75) this.fx.spark(ball.position); else this.fx.trail(ball.position);
        if (v < 1) { requestAnimationFrame(step); return; }
        this.misc.remove(ball); (ball.material as THREE.Material).dispose();
        this.impact(to, 'miss');
        f.ball(b.clone().setY(0.3), 0.55, 0.8, { rise: 2, fall: 4, water: true }); f.ring(b, 1.8, 0.9);
        res();
      };
      step();
    });
  }

  /** What a blow does where it lands: water, sparks or fire. */
  private impact(target: Cell, outcome: ShotOutcome) {
    const at = cellCenter(target).setY(0.25);
    this.seas[target.side].bump(target.x, target.y, 1);
    if (outcome === 'miss' || outcome === 'wreck') { this.fx.water(at); this.sound('plunge'); }
    else if (outcome === 'clang') { this.fx.clang(at.setY(0.5)); this.shake(0.12); this.sound('clang'); }
    else if (outcome === 'flood') {
      // Below the waterline: less fire than timber, and the sea thrown up her side.
      this.burst(at.clone().setY(0.4), 0.42); this.fx.splinters(at.clone().setY(0.35), 34, 0.9); this.fx.water(at);
      for (let i = 0; i < 3; i++) this.finale.ball(at.clone().add(new THREE.Vector3((i - 1) * 0.28, 0.1, 0.15)), 0.45, 0.8, { wait: 0.06 + i * 0.04, rise: 2, fall: 4.5, water: true });
      this.finale.ring(at, 2.4, 0.9); this.shake(0.3); this.sound('hit'); this.sound('plunge');
    }
    else { this.burst(at.setY(0.45), 0.62); this.shake(outcome === 'sunk' ? 0.5 : 0.28); this.sound('hit'); }
  }

  /** A ball striking home: the same drawn fire as the great blasts, in small. */
  private burst(p: THREE.Vector3, k: number) {
    const f = this.finale;
    this.fx.explosion(p);
    f.ball(p, k, 0.7, { rise: 0.7 }); f.ball(p.clone().add(new THREE.Vector3(0.18, 0.2, 0)), k * 0.7, 0.95, { wait: 0.05, rise: 1.2, soot: 0.35 });
    f.light(p, 3.6 * k + 0.8, 0.8, 0.3);
  }

  /** The powder magazine of a lost ship goes up: the great explosion, scaled to her length. */
  private magazine(at: THREE.Vector3, side: Side, len: number, great = 0) {
    const k = (0.75 + len * 0.13) * BLAST.scale, base = at.clone().setY(0.45);
    if (great) this.fx.wreckage(base, k * great);
    else { this.fx.blast(base, k); this.sound('explosion'); this.shake(calm ? 0 : (0.55 + len * 0.08) * BLAST.shake); }
    if (!calm && !great) { this.hitStop = BLAST.hitStop; this.flashAmt = BLAST.flash; }
    // The sea heaves around her.
    this.blasts.push({ at: at.clone(), side, t: this.time, k });
    const cx = Math.floor(at.x - origin[side].x), cz = Math.floor(at.z - origin[side].z);
    if (!great) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const d = Math.hypot(dx, dy); if (d <= 2.3 && inBoard(cx + dx, cz + dy)) this.seas[side].bump(cx + dx, cz + dy, 0.5 * (1 - d / 3)); }
    this.scatter(base, len, k, great || 1, 0.55);
  }
  /** Wreckage thrown into the air: planks (some of them burning) and a broken mast. */
  private scatter(base: THREE.Vector3, len: number, k: number, much: number, burning: number) {
    const n = Math.round((6 + len * 2) * BLAST.chunks * much);
    for (let i = 0; i <= n; i++) {
      const mast = i === n, a = Math.random() * Math.PI * 2, out = (mast ? 1.2 : 1.6 + Math.random() * 2.4) * k;
      const geo = mast ? new THREE.CylinderGeometry(0.03, 0.045, 0.9 + len * 0.18, 6) : G.plank;
      const m = new THREE.Mesh(geo, mast ? M.mast : M.debris);
      if (!mast) m.scale.set(0.8 + Math.random() * 1.8, 1 + Math.random(), 0.8 + Math.random() * 0.8);
      m.position.copy(base).add(new THREE.Vector3((Math.random() - 0.5) * 0.4, Math.random() * 0.3, (Math.random() - 0.5) * 0.4));
      m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      this.misc.add(m);
      this.chunks.push({ m, mast, burn: !mast && Math.random() < burning, t: this.time, landed: 0,
        v: new THREE.Vector3(Math.cos(a) * out, (mast ? 6.5 : 3.5 + Math.random() * 4) * Math.sqrt(k), Math.sin(a) * out),
        spin: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 14) });
    }
  }
  /** What a lost ship leaves on the water: barrels and a spar, or the merchantman's crates. Iron leaves nothing. */
  private flotsamFrom(o: ShipObj) {
    if (o.kind === 'ironclad') return;
    const n = o.kind === 'merchant' ? 5 : 2 + Math.floor(o.len / 2);
    for (let i = 0; i < n; i++) {
      const crate = o.kind === 'merchant' && i < 4, spar = !crate && i === n - 1;
      const m = new THREE.Mesh(crate ? G.crate : spar ? G.spar : G.barrel, crate ? M.crate : M.mast);
      const along = (i / Math.max(1, n - 1) - 0.5) * o.len * 0.8, yaw = o.root.rotation.y;
      m.position.set(o.root.position.x + Math.cos(yaw) * along, 0.1, o.root.position.z - Math.sin(yaw) * along);
      m.rotation.set(spar ? Math.PI / 2 : crate ? 0 : Math.PI / 2, Math.random() * 6, 0);
      this.misc.add(m);
      this.flotsam.push({ m, t: this.time, ph: Math.random() * 6, v: new THREE.Vector3((Math.random() - 0.5) * 0.25, 0, (Math.random() - 0.5) * 0.25) });
    }
  }
  /** One frame of the blasts and their wreckage. */
  private blastFrame(dt: number, t: number) {
    for (const b of [...this.blasts]) {
      const age = t - b.t;
      // Smoke hangs over the place for a few seconds, thinning.
      const s = 1 - age / Math.max(0.5, BLAST.smoke);
      if (s > 0) this.fx.plume(b.at.clone().setY(0.3), dt, s);
      else this.blasts.splice(this.blasts.indexOf(b), 1);
    }
    for (const c of [...this.chunks]) {
      if (!c.landed) {
        c.v.y -= 9.8 * dt;
        c.m.position.addScaledVector(c.v, dt);
        c.m.rotation.x += c.spin.x * dt; c.m.rotation.y += c.spin.y * dt; c.m.rotation.z += c.spin.z * dt;
        if (c.burn) this.fx.spark(c.m.position);
        const sea = calm ? 0 : waveH(c.m.position.x, c.m.position.z, t);
        if (c.v.y < 0 && c.m.position.y <= sea + 0.05) {
          c.landed = t; this.fx.splashSmall(c.m.position.clone().setY(0.1));
          if (c.mast) this.sound('mast');
          c.m.rotation.set(0, c.m.rotation.y, Math.PI / 2 * (c.mast ? 1 : 0));
        }
      } else {
        // Afloat a while on the swell, then gone under.
        const age = t - c.landed, sea = calm ? 0 : waveH(c.m.position.x, c.m.position.z, t);
        c.m.position.y = sea + 0.06 - Math.max(0, age - 5) * 0.08;
        c.m.rotation.x = 0.15 * Math.sin(t * 1.9 + c.spin.x);
        if (age > 7) { this.misc.remove(c.m); if (c.mast) c.m.geometry.dispose(); this.chunks.splice(this.chunks.indexOf(c), 1); }
      }
    }
    this.flashAmt = Math.max(0, this.flashAmt - dt * 2.2);
    // Flotsam drifts with the wind, bobs on the swell, and after a while is gone.
    for (const f of [...this.flotsam]) {
      const age = t - f.t;
      f.m.position.x += (f.v.x + this.fx.wind.x * 0.12) * dt; f.m.position.z += (f.v.z + this.fx.wind.z * 0.12) * dt;
      f.v.multiplyScalar(Math.exp(-dt * 0.4));
      f.m.position.y = (calm ? 0 : waveH(f.m.position.x, f.m.position.z, t)) + 0.05 - Math.max(0, age - 22) * 0.06;
      f.m.rotation.z = 0.2 * Math.sin(t * 1.6 + f.ph);
      if (age > 25) { this.misc.remove(f.m); this.flotsam.splice(this.flotsam.indexOf(f), 1); }
    }
  }

  /** The Kraken's own way with a ship: an arm falls across her, and once the other blows of this lash have landed (in
   *  `after` ms) all of them close on her, haul her in, break her and drag her under. Resolves when the sea is shut. */
  private async take(o: ShipObj, target: Cell, after: number): Promise<void> {
    const at = cellCenter(target);
    this.feasting++;
    this.double(o);
    if (o.revealing) {
      // She comes up out of nothing under the falling arm.
      const t0 = performance.now(), step = () => {
        if (!o.revealing) return;
        this.setReveal(o, Math.min(0.99, (performance.now() - t0) / 540)); requestAnimationFrame(step);
      };
      step();
    }
    await this.kraken.slam(at);
    if (o.revealing) { o.revealing = false; this.setReveal(o, 1); }
    o.handled = true;
    this.sound('crush'); this.shake(0.55);
    this.fx.splinters(at.clone().setY(0.4), 50, 1);
    for (let i = 0; i < 8; i++) this.fx.splashSmall(at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.4, 0.1, (Math.random() - 0.5) * 1.4)));
    this.seas[o.side].bump(target.x, target.y, 0.6);
    // Two ships lost to one lash are taken one after the other.
    const turn = Promise.all([this.feast, new Promise((res) => setTimeout(res, after + 380))]).then(() => this.abyss(o));
    this.feast = turn;
    await turn;
    if (--this.feasting <= 0) this.feasting = 0;
  }
  private abyss(o: ShipObj): Promise<void> {
    const f = this.finale, green: [number, number, number] = [0.14, 0.72, 0.55], k = 0.8 + o.len * 0.1;
    // Hauled in until the middle of her lies in the Kraken's patch.
    const D = new THREE.Vector3(Math.cos(o.yaw), 0, -Math.sin(o.yaw)), off = this.kraken.center.clone().sub(o.pos).setY(0), way = off.dot(D);
    const along = way - Math.max(-0.35, Math.min(0.35, way)), side = off.clone().addScaledVector(D, -way);
    // Never through another ship: she is hauled only as far as there is open water.
    const squares = (q: ShipObj, at: THREE.Vector3) => Array.from({ length: q.len }, (_, i) => { const k = i - (q.len - 1) / 2; return new THREE.Vector3(at.x + Math.cos(q.yaw) * k, 0, at.z - Math.sin(q.yaw) * k); });
    const others = [...this.ships.values()].filter((q) => q !== o && q.side === o.side && q.state === 'afloat').flatMap((q) => squares(q, q.pos));
    const clear = (at: THREE.Vector3) => squares(o, at).every((a) => others.every((c) => Math.max(Math.abs(a.x - c.x), Math.abs(a.z - c.z)) > 0.9));
    const to = o.pos.clone();
    for (let i = 1; i <= 20; i++) { const at = o.pos.clone().addScaledVector(D, along * i / 20); if (!clear(at)) break; to.copy(at); }
    const aside = to.clone().addScaledVector(side, 0.45);
    if (clear(aside)) to.copy(aside);
    o.abyss = { t0: performance.now(), from: o.pos.clone(), to, broken: false };
    o.state = 'sinking';
    this.spectacle(o, to, 4.2);
    const foot = (o.foot ??= this.footprint(o)), n = o.len <= 2 ? 4 : o.len === 3 ? 5 : 6, grips: Grip[] = [];
    for (let i = 0; i < n; i++) {
      // Alternately stern and bow, from amidships outwards.
      const s = i % 2 ? 1 : -1, x = s * o.len * (0.1 + 0.13 * (i >> 1));
      grips.push({ hull: s > 0 && o.half ? o.half.tilt : o.tilt, x, beam: foot.beam, high: Math.max(0.3, o.model.deckY) });
    }
    this.kraken.grasp(grips);
    this.sound('grasp'); f.shade(0.4, 3); f.light(to, 5, 0.7, 1.5, green);
    // She is squeezed: timbers go one after another and the sea boils round her.
    for (let i = 0; i < 9; i++) this.beat(0.35 + i * 0.14, () => {
      f.light(to, 5 + i * 0.5, 0.5 + i * 0.06, 0.9, green); this.shake(0.05 + i * 0.03);
      const p = o.tilt.localToWorld(new THREE.Vector3((Math.random() - 0.5) * o.len * 0.8, 0.3, 0));
      this.fx.splinters(p, 5 + i * 2, 0.6);
      for (let j = 0; j < 3; j++) this.fx.splashSmall(this.along(o, Math.random() - 0.5, 0.1).add(new THREE.Vector3((Math.random() - 0.5) * 1.6, 0, (Math.random() - 0.5) * 1.6)));
    });
    this.beat(1.62, () => f.shade(0.62, 14));
    this.beat(1.8, () => {
      this.sound('rend');
      o.abyss!.broken = true; this.snap(o, 0);
      f.shade(0.25, 12); f.light(to, 12, 0.95, 0.9, green); f.ring(to, 7 + o.len * 0.4, 1.2);
      const c = to.clone().setY(0.6);
      this.fx.splinters(c, 130, 1.4); this.scatter(c, o.len, k, 1.8, 0);
      this.heave(o, 40, k * 0.8);
      this.hitStop = 0.08; this.shake(1.1);
    });
    this.beat(2.78, () => {
      this.sound('maw');
      f.ring(to, 13, 2); f.light(to, 14, 0.8, 0.9, green);
      // The hole they leave shuts with a clap: a crown of water, then the last of it from the middle.
      for (let i = 0; i < 9; i++) { const a = i * 0.698, r = o.len * 0.26 + 0.5; f.ball(to.clone().add(new THREE.Vector3(Math.cos(a) * r, 0.25, Math.sin(a) * r)), 1.05 * k, 1.15, { wait: Math.random() * 0.06, rise: 2.4, fall: 4.6, water: true }); }
      for (let i = 0; i < 4; i++) f.ball(to.clone().setY(0.3 + i * 0.35), (1.35 - i * 0.16) * k, 1.2, { wait: 0.12 + i * 0.03, rise: 2.6 + i * 0.8, fall: 5.5, water: true });
      this.heave(o, 150, k * 1.15); this.shake(1.3);
    });
    this.beat(3.1, () => { this.flotsamFrom(o); this.kraken.release(); });
    this.beat(3.25, () => f.shade(0, 1.5));
    return new Promise((res) => setTimeout(res, 4300));
  }
  /** A ship in the Kraken's arms, moment by moment. */
  private hauled(o: ShipObj, dt: number, t: number) {
    const b = o.abyss!, a = (performance.now() - b.t0) / 1000, p = o.root.position;
    const ss = (x: number, lo: number, hi: number) => { const v = Math.max(0, Math.min(1, (x - lo) / (hi - lo))); return v * v * (3 - 2 * v); };
    o.pos.lerpVectors(b.from, b.to, ss(a, 0.2, 1.4));
    if (a > 0.5 && a < 4.4) this.fx.whirl(o.pos.clone().setY(0.1), dt, 0.7 + o.len * 0.14);
    if (a > 2.9) this.fx.bubbles(o.pos.clone().setY(0.1), dt * 2);
    const sea = waveH(p.x, p.z, t), hug = ss(a, 0, 1), strain = ss(a, 0.5, 1.7);
    for (const m of [...o.model.mats, ...(o.half?.model.mats ?? [])]) { m.uniforms.uTint.value.setHex(0x0c1a17); m.uniforms.uTintAmt.value = 0.3 * hug; }
    if (!b.broken) {
      const jolt = 0.035 * strain;
      o.tilt.position.set(0, sea * (1 - hug) + 0.24 * hug + 0.12 * strain + jolt * Math.sin(t * 43), 0);
      o.tilt.rotation.set(0.32 * ss(a, 0.15, 1.1) + jolt * Math.sin(t * 57), 0, -0.1 * strain + jolt * Math.sin(t * 49));
      o.half?.tilt.position.copy(o.tilt.position); o.half?.tilt.rotation.copy(o.tilt.rotation);
      return;
    }
    // Broken: both halves hoisted clear of the water, held there a moment, then torn down.
    const w = a - 1.8, up = ss(w, 0, 0.42), down = Math.max(0, Math.min(1, (w - 0.66) / 0.36)) ** 2;
    for (const s of [-1, 1]) {
      const g = s < 0 ? o.tilt : o.half?.tilt;
      if (!g) continue;
      g.position.set(s * (0.1 + 0.07 * o.len) * up, 0.36 + 1.1 * up - (3 + o.len * 0.45) * down, 0);
      g.rotation.set(0.32 - s * 0.45 * up, 0, s * (0.8 * up + 0.45 * down) + 0.03 * Math.sin(t * 31 + s) * (1 - down));
    }
    if (w > 1.05 && o.state !== 'wreck') { o.state = 'wreck'; o.root.visible = false; }
  }

  /** The Kraken brings a tentacle down on a cell. Resolves on impact. */
  async lash(target: Cell, outcome: ShotOutcome, after = 0): Promise<void> {
    // The blow that finishes a ship is no gunshot: the Kraken takes her whole (unless motion is to be kept down).
    const takes = outcome === 'sunk' && this.kraken.active && !calm, doomed = outcome === 'sunk' ? this.doomedAt(target, takes) : null;
    if (doomed && takes && !this.gone(doomed)) return this.take(doomed, target, after);
    if (this.kraken.active) {
      await this.kraken.slam(cellCenter(target));
      // The arm falls full length on the water, whatever lies under its tip.
      for (let i = 0; i < 5; i++) this.fx.splashSmall(cellCenter(target).add(new THREE.Vector3((Math.random() - 0.5) * 0.9, 0.1, (Math.random() - 0.5) * 0.9)));
    }
    this.sound('slam');
    if (doomed) { this.shake(0.2); this.sinkNow(doomed); return; }
    this.shake(0.2);
    this.impact(target, outcome);
  }

  /** The maelstrom takes a section of a ship. */
  drown(target: Cell, outcome: ShotOutcome) {
    const doomed = outcome === 'sunk' ? this.doomedAt(target) : null;
    if (doomed) this.sinkNow(doomed); else this.impact(target, outcome === 'hit' || outcome === 'sunk' || outcome === 'flood' ? outcome : 'miss');
  }

  /** A spyglass sweeping its 5×5 patch. */
  sweep(c: Cell): Promise<void> {
    this.seas[c.side].scan(c.x, c.y, this.time, Sea.scanStyle, c.side === 'enemy' ? 0xffd27a : C.wax);
    this.sound('glass');
    return new Promise((res) => setTimeout(res, 1450));
  }

  coins(c: Cell, mine = true) { this.fx.coins(cellCenter(c).setY(0.4)); this.sound(mine ? 'treasure' : 'coin'); }
}
