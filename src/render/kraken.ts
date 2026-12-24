// The Kraken: tentacles that rise from a patch of sea, coil and sway, and whip down. Each arm is one skin drawn over
// a curve worked out afresh every frame, with two rows of suckers down its inner side, inked like the ships.
import * as THREE from 'three';
import { waveH } from './sea';

const ARMS = 6, RINGS = 46, SIDES = 14, PAIRS = 21;
/** The blow, in seconds from its start: reared back, landed, let go, done. */
const REAR = 0.36, LAND = 0.56, HOLD = 1.0, END = 1.75;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const VERT = /* glsl */ `
varying vec3 vN, vW;
varying vec2 vUv;
void main() {
  vUv = uv;
  mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
  m = modelMatrix * instanceMatrix;
  #endif
  vN = mat3(m) * normal;
  vec4 w = m * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = /* glsl */ `
uniform vec3 uLight;
uniform float uSea, uTime, uCup;
varying vec3 vN, vW;
varying vec2 vUv;
float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
void main() {
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
  if (!gl_FrontFacing) n = -n;
  vec3 back = vec3(0.128, 0.050, 0.026), dark = vec3(0.050, 0.021, 0.013), belly = vec3(0.54, 0.34, 0.18), base;
  float a = vUv.y * 6.28318;
  if (uCup > 0.5) {
    // A sucker: a pale fleshy lip round a dark cup.
    base = mix(dark, vec3(0.70, 0.49, 0.29), smoothstep(0.28, 0.55, vUv.y));
  } else {
    // The skin: mottled and dark on the back, pale down the side that grips, wrinkled across.
    vec3 q = vec3(cos(a) * 1.6, sin(a) * 1.6, vUv.x * 26.0);
    float m = noise(q) * 0.65 + noise(q * 2.7) * 0.35;
    base = mix(dark, back, smoothstep(0.34, 0.58, m));
    base = mix(base, vec3(0.235, 0.105, 0.048), smoothstep(0.62, 0.72, m));
    base = mix(base, belly, smoothstep(0.42, 0.78, cos(a) + (m - 0.5) * 0.35));
    base *= 1.0 - 0.5 * smoothstep(0.55, 1.0, sin(vUv.x * 190.0 + noise(q) * 4.0)) * (1.0 - vUv.x) * smoothstep(-0.2, 0.5, abs(sin(a)));
  }
  // The engraver's light: three bands, hatched in the shade.
  float d = dot(n, uLight) * 0.5 + 0.5, band = d > 0.6 ? 1.15 : d > 0.38 ? 0.8 : 0.5, hatch = 1.0;
  vec2 f = gl_FragCoord.xy;
  if (d <= 0.6) hatch -= 0.22 * step(0.55, fract((f.x + f.y) / 5.0));
  if (d <= 0.38) hatch -= 0.22 * step(0.55, fract((f.x - f.y) / 5.0));
  vec3 c = base * band * hatch;
  // Wet: a hard glint along the crown, and the sea running off just above the water.
  float wet = uCup > 0.5 ? 0.25 : 1.0, h = vW.y - uSea;
  float spec = pow(max(dot(n, normalize(uLight + v)), 0.0), 38.0);
  c += vec3(0.95, 0.85, 0.66) * smoothstep(0.45, 0.75, spec) * step(0.42, fract((f.x + f.y) / 4.0)) * 0.34 * wet;
  c *= mix(0.6, 1.0, smoothstep(0.05, 0.45, h));
  // Her outline, in ink, where the skin turns away.
  float turn = abs(dot(n, v));
  c = mix(vec3(0.012, 0.007, 0.005), c, smoothstep(0.16, 0.34, turn));
  // Foam where she breaks the surface.
  float lace = noise(vec3(vW.xz * 9.0, uTime * 1.3));
  c = mix(c, vec3(0.86, 0.82, 0.7), step(h, 0.035 + 0.10 * lace));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

const V = () => new THREE.Vector3();
const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

/** Where an arm takes hold: `x` along the hull of `hull` (its own frame, the waterline at 0), half her beam and height. */
export interface Grip { hull: THREE.Object3D; x: number; beam: number; high: number }

interface Arm {
  skin: THREE.Mesh; cups: THREE.InstancedMesh; sea: { value: number };
  /** Where it breaks the water, and the way out from the middle of the patch. */
  base: THREE.Vector3; ang: number;
  /** Its own habits: phase, length, girth, which way it coils (in over the prey, or out) and how tightly. */
  ph: number; len: number; girth: number; coil: 1 | -1; turns: number;
  up: number; aim: THREE.Vector3 | null; t0: number; done?: () => void;
  /** What it is wound round, how far it has closed on it (0 to 1), and how long it waits before it moves. */
  grip?: Grip; hold: number; late: number;
}

export class Kraken {
  group = new THREE.Group();
  private arms: Arm[] = [];
  private rise = 0;
  private want = 0;
  /** Seconds the arms have been closing on a ship; null when they hold none. */
  private closing: number | null = null;
  center = new THREE.Vector3();
  private time = { value: 0 };
  // The curve of the arm now being drawn: its points, its way along, the side that grips, and its girth.
  private P = Array.from({ length: RINGS + 1 }, V);
  private T = Array.from({ length: RINGS + 1 }, V);
  private G = Array.from({ length: RINGS + 1 }, V);
  private R = new Float32Array(RINGS + 1);

  constructor() {
    const light = { value: new THREE.Vector3(-0.45, 0.8, 0.4).normalize() };
    // A cup seen in section, from its hollow out over the lip and down to the skin.
    const cup = new THREE.LatheGeometry([[0, 0.05], [0.42, 0.1], [0.62, 0.42], [0.84, 0.5], [1, 0.3], [1.04, -0.35]].map(([x, y]) => new THREE.Vector2(x, y)), 11);
    const index: number[] = [], uv: number[] = [], W = SIDES + 1;
    for (let i = 0; i <= RINGS; i++) for (let j = 0; j <= SIDES; j++) {
      uv.push(i / RINGS, j / SIDES);
      if (i < RINGS && j < SIDES) { const a = i * W + j, b = a + W; index.push(a, a + 1, b, a + 1, b + 1, b); }
    }
    for (let i = 0; i < ARMS; i++) {
      const sea = { value: 0 };
      const mat = (c: number) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, uniforms: { uLight: light, uSea: sea, uTime: this.time, uCup: { value: c } } });
      const geo = new THREE.BufferGeometry(), n = (RINGS + 1) * W * 3;
      for (const k of ['position', 'normal']) geo.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n), 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(index);
      const skin = new THREE.Mesh(geo, mat(0)), cups = new THREE.InstancedMesh(cup, mat(1), PAIRS * 2);
      skin.castShadow = true;
      // They move every frame: their bounds are not worth keeping.
      skin.frustumCulled = cups.frustumCulled = false;
      this.group.add(skin, cups);
      this.arms.push({ skin, cups, sea, base: V(), ang: 0, ph: i * 1.9, len: [4.9, 4.1, 5.2, 4.3, 4.7, 3.9][i], girth: [0.27, 0.23, 0.28, 0.24, 0.26, 0.22][i], coil: i % 3 === 1 ? 1 : -1, turns: [7.0, 7.9, 6.4, 8.3, 7.2, 7.6][i], up: 0, aim: null, hold: 0, late: 0, t0: 0 });
    }
    this.group.visible = false;
  }

  /** Where the Kraken holds the sea, or null to let it sink away. */
  setZone(center: THREE.Vector3 | null) {
    this.want = center ? 1 : 0;
    if (!center) return;
    this.center.copy(center);
    this.arms.forEach((a, i) => {
      a.ang = (i / ARMS) * Math.PI * 2 + 0.4 + 0.22 * Math.sin(i * 2.4);
      const r = 1.22 + 0.16 * Math.sin(i * 3.7);
      a.base.set(center.x + Math.cos(a.ang) * r, 0, center.z + Math.sin(a.ang) * r);
    });
  }
  get active() { return this.want > 0; }

  /** Where each arm breaks the water, and how fast it is coming up or going down (0 when it holds). */
  roots(): { at: THREE.Vector3; stir: number }[] {
    return this.group.visible ? this.arms.filter((a) => a.up > 0.15).map((a) => ({ at: a.base, stir: Math.abs(this.want - a.up) })) : [];
  }

  /** One tentacle rears back and comes down on `target`. Resolves at the moment of impact. */
  slam(target: THREE.Vector3): Promise<void> {
    // The free arm that can strike it at a good stretch: neither under its own root nor across the whole patch.
    const reach = (a: Arm) => Math.abs(Math.hypot(a.base.x - target.x, a.base.z - target.z) - 2) + (a.aim ? 100 : 0);
    const best = this.arms.reduce((b, a) => (reach(a) < reach(b) ? a : b));
    best.done?.();
    return new Promise((res) => { best.aim = target.clone(); best.t0 = performance.now(); best.done = res; });
  }

  /** The arms close on a ship: each grip goes to the nearest arm still free, one after another. */
  grasp(grips: Grip[]) {
    this.closing = 0;
    const free = new Set(this.arms), at = V();
    grips.forEach((g, i) => {
      g.hull.updateWorldMatrix(true, false);
      at.set(g.x, 0, 0).applyMatrix4(g.hull.matrixWorld);
      let best: Arm | null = null;
      for (const a of free) if (!best || a.base.distanceToSquared(at) < best.base.distanceToSquared(at)) best = a;
      if (best) { free.delete(best); best.grip = g; best.late = i * 0.07; }
    });
  }
  /** They let go, and go back to swaying. */
  release() { this.closing = null; }
  /** Let go at once: a new battle. */
  drop() { this.closing = null; for (const a of this.arms) { a.grip = undefined; a.hold = 0; } }

  /** Wind the arm round what it holds: out of the water and over her side, then round and round the hull. */
  private wind(a: Arm, t: number) {
    const { P, G } = this, g = a.grip!, m = g.hull.matrixWorld, NECK = 0.36, turns = 1.2;
    g.hull.updateWorldMatrix(true, false);
    const near = g.hull.worldToLocal(a.base.clone()).z >= 0 ? 1 : -1, out = Math.sign(g.x) || 1;
    const p = V(), axis = V(), start = V(), c1 = a.base.clone().setY(1.25), c2 = V();
    const ring = (f: number, girth: number, into: THREE.Vector3) => {
      const th = 0.1 + f * turns * Math.PI * 2, squeeze = 1 + 0.05 * Math.sin(t * 5 + a.ph - f * 6);
      return into.set(g.x + out * 0.42 * f, g.high * 0.42 + (g.high * 0.62 + girth * 0.85) * Math.sin(th) * squeeze, near * (g.beam + girth * 0.8) * Math.cos(th) * squeeze).applyMatrix4(m);
    };
    ring(0, this.R[Math.round(NECK * RINGS)], start);
    c2.set(g.x, g.high + 0.25, near * (g.beam + 0.75)).applyMatrix4(m);
    for (let i = 0; i <= RINGS; i++) {
      const u = i / RINGS, k = smooth(a.hold * 1.6 - 0.6 * u);
      if (k <= 0) continue;
      if (u < NECK) {
        const s = u / NECK, r = 1 - s;
        p.set(0, 0, 0).addScaledVector(P[0], r * r * r).addScaledVector(c1, 3 * r * r * s).addScaledVector(c2, 3 * r * s * s).addScaledVector(start, s * s * s);
      } else ring((u - NECK) / (1 - NECK), this.R[i], p);
      axis.set(g.x, g.high * 0.42, 0).applyMatrix4(m).sub(p).normalize();
      P[i].lerp(p, k); G[i].lerp(axis, k);
    }
  }

  /** Work out where the arm lies now. */
  private curve(a: Arm, t: number) {
    const { P, T, G, R } = this, ds = a.len / RINGS;
    const e = a.aim ? (performance.now() - a.t0) / 1000 : 0;
    const rear = a.aim ? (e < REAR ? smooth(e / REAR) : 1 - smooth((e - REAR) / (LAND - REAR))) : 0;
    const blow = a.aim ? (e < REAR ? 0 : e < LAND ? ((e - REAR) / (LAND - REAR)) ** 2 : e < HOLD ? 1 : 1 - smooth((e - HOLD) / (END - HOLD))) : 0;
    const turnAng = a.ang + 0.16 * Math.sin(t * 0.37 + a.ph), ox = Math.cos(turnAng), oz = Math.sin(turnAng);
    const sunk = -(1 - a.up) * a.len * 0.72 - 0.35, breathe = 0.5 * Math.sin(t * 0.8 + a.ph);
    // Which way the blow goes, how far, and where along the arm it meets the target.
    let bx = 0, bz = 0, far = 0;
    if (a.aim) {
      bx = a.aim.x - a.base.x; bz = a.aim.z - a.base.z; far = Math.hypot(bx, bz);
      if (far < 0.3) { bx = -ox; bz = -oz; } else { bx /= far; bz /= far; }
    }
    let x = a.base.x, y = sunk, z = a.base.z;
    for (let i = 0; i <= RINGS; i++) {
      const u = i / RINGS;
      // At rest: up out of the water, bowed one way, then coiling the other ever more tightly to the tip. Slow waves
      // run up it from the root. Rearing for a blow, the coil opens and the whole arm leans away from its prey.
      const coil = (a.turns + breathe) * Math.max(0, (u - 0.32) / 0.68) ** 1.8 * (1 - 0.72 * rear);
      const bend = a.coil * (coil - 0.62 * Math.sin(Math.PI * Math.min(1, u / 0.62))) + 0.2 * Math.sin(t * 1.3 + a.ph - u * 5) * Math.min(1, u * 2.5);
      const side = 0.3 * Math.sin(t * 0.85 + a.ph * 2.3 - u * 3.6) * Math.min(1, u * 2) + 0.22 * u;
      const sb = Math.sin(bend), cb = Math.cos(bend), ss = Math.sin(side), cs = Math.cos(side);
      P[i].set(x - bx * rear * 1.1 * u * u, y, z - bz * rear * 1.1 * u * u);
      G[i].set(ox * cb, -sb, oz * cb).multiplyScalar(a.coil);
      x += (ox * sb * cs - oz * ss) * ds; y += cb * cs * ds; z += (oz * sb * cs + ox * ss) * ds;
      R[i] = a.girth * (0.94 * (1 - u) ** 0.8 + 0.055) * (1 + 0.25 * Math.max(0, 1 - u * 7));
      if (blow > 0) {
        // Struck: an arch from the root, then flat along the water through the target. The tip comes after the rest.
        const k = smooth(blow * 1.45 - 0.45 * u), s = u * (far + 0.75), over = s - far;
        const ty = over < 0 ? 0.24 + (0.55 + 0.25 * far) * Math.sin(Math.PI * (s / Math.max(far, 0.3))) ** 0.8 : 0.24 + 0.2 * over * over;
        const w = 0.16 * Math.sin(u * 7 + a.ph) * u;
        P[i].x += (a.base.x + bx * s - bz * w - P[i].x) * k;
        P[i].z += (a.base.z + bz * s + bx * w - P[i].z) * k;
        P[i].y += (Math.max(ty, R[i] * 0.7) - 0.35 * Math.max(0, 1 - u * 8) - P[i].y) * k;
        G[i].lerp(new THREE.Vector3(0, -1, 0), k);
      }
    }
    if (a.grip && a.hold > 0) this.wind(a, t);
    // The way along, from the points themselves, and the gripping side squared up to it.
    for (let i = 0; i <= RINGS; i++) {
      T[i].subVectors(P[Math.min(RINGS, i + 1)], P[Math.max(0, i - 1)]).normalize();
      G[i].addScaledVector(T[i], -G[i].dot(T[i]));
      if (G[i].lengthSq() < 1e-4) G[i].copy(i ? G[i - 1] : T[i].clone().cross(new THREE.Vector3(1, 0, 0)));
      G[i].normalize();
    }
  }

  /** Draw the skin and the suckers over the curve. */
  private flesh(a: Arm) {
    const { P, T, G, R } = this, B = V(), n = V();
    const pos = a.skin.geometry.attributes.position as THREE.BufferAttribute, nor = a.skin.geometry.attributes.normal as THREE.BufferAttribute;
    let q = 0;
    for (let i = 0; i <= RINGS; i++) {
      B.crossVectors(T[i], G[i]);
      const r = i === RINGS ? 0 : R[i];
      for (let j = 0; j <= SIDES; j++, q++) {
        const th = (j / SIDES) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
        n.set(0, 0, 0).addScaledVector(G[i], c).addScaledVector(B, s);
        // Rounder on the back, flatter where it grips.
        const rr = r * (1 - 0.2 * Math.max(0, c) ** 2);
        pos.setXYZ(q, P[i].x + n.x * rr, P[i].y + n.y * rr, P[i].z + n.z * rr);
        nor.setXYZ(q, n.x, n.y, n.z);
      }
    }
    pos.needsUpdate = nor.needsUpdate = true;
    const m = new THREE.Matrix4(), ax = V(), at = V();
    for (let k = 0; k < PAIRS * 2; k++) {
      // Two rows, staggered, closing up and dwindling towards the tip.
      const u = 0.07 + 0.9 * (((k >> 1) + (k & 1) * 0.5) / PAIRS) ** 0.86, f = u * RINGS, i = Math.min(RINGS - 1, Math.floor(f)), w = f - i;
      const th = k & 1 ? 0.5 : -0.5, r = R[i] + (R[i + 1] - R[i]) * w, size = r * 0.33;
      B.crossVectors(T[i], G[i]);
      n.set(0, 0, 0).addScaledVector(G[i], Math.cos(th)).addScaledVector(B, Math.sin(th));
      ax.crossVectors(n, T[i]).normalize();
      at.lerpVectors(P[i], P[i + 1], w).addScaledVector(n, r * 0.85);
      m.makeBasis(ax.clone().multiplyScalar(size), n.clone().multiplyScalar(size), V().crossVectors(ax, n).multiplyScalar(size)).setPosition(at);
      a.cups.setMatrixAt(k, m);
    }
    a.cups.instanceMatrix.needsUpdate = true;
  }

  update(dt: number, t: number) {
    this.rise += (this.want - this.rise) * Math.min(1, dt * 2.6);
    this.group.visible = this.rise > 0.02;
    if (!this.group.visible) return;
    this.time.value = t;
    if (this.closing !== null) this.closing += dt;
    this.arms.forEach((a, i) => {
      // One after another out of the deep.
      a.up = smooth(this.rise * 1.45 - 0.09 * i);
      if (a.aim) {
        const e = (performance.now() - a.t0) / 1000;
        if (e >= LAND && a.done) { a.done(); a.done = undefined; }
        if (e >= END) a.aim = null;
      }
      if (a.grip) {
        a.hold = this.closing !== null ? Math.max(a.hold, Math.min(1, (this.closing - a.late) / 0.95)) : a.hold - dt / 1.1;
        if (a.hold <= 0 && this.closing === null) { a.grip = undefined; a.hold = 0; }
      }
      a.sea.value = calm ? 0 : waveH(a.base.x, a.base.z, t);
      this.curve(a, calm ? a.ph : t);
      this.flesh(a);
    });
  }
}
