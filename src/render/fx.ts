// A small particle system and the effects built on it: gun smoke, splashes, fire.
import * as THREE from 'three';

type V = THREE.Vector3;
interface Opt { g?: number; drag?: number; grow?: number }

const VERT = /* glsl */ `
attribute vec4 aColor;
attribute float aSize;
uniform float uScale;
varying vec4 vColor;
void main() {
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */ `
varying vec4 vColor;
void main() {
  float a = smoothstep(0.5, 0.12, length(gl_PointCoord - 0.5)) * vColor.a;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor.rgb, a);
  #include <colorspace_fragment>
}`;

class Pool {
  points: THREE.Points;
  private pos: Float32Array; private col: Float32Array; private size: Float32Array;
  private vel: Float32Array; private life: Float32Array; private max: Float32Array;
  private g: Float32Array; private drag: Float32Array; private grow: Float32Array; private base: Float32Array; private alpha: Float32Array;
  /** How many are alive: they are kept packed at the front, oldest first, so only they are worked on and sent. */
  private n = 0;
  private mat: THREE.ShaderMaterial;

  constructor(additive: boolean, private cap = 2400) {
    const f = (n: number) => new Float32Array(cap * n);
    this.pos = f(3); this.col = f(4); this.size = f(1); this.vel = f(3); this.life = f(1); this.max = f(1);
    this.g = f(1); this.drag = f(1); this.grow = f(1); this.base = f(1); this.alpha = f(1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uScale: { value: 600 } },
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.visible = false;
  }
  setScale(s: number) { this.mat.uniforms.uScale.value = s; }

  emit(p: V, v: V, life: number, size: number, c: [number, number, number], alpha = 1, o: Opt = {}) {
    // Full: the newest gives way.
    const i = this.n < this.cap ? this.n++ : this.cap - 1;
    this.pos.set([p.x, p.y, p.z], i * 3); this.vel.set([v.x, v.y, v.z], i * 3);
    this.col.set([c[0], c[1], c[2], alpha], i * 4);
    this.life[i] = this.max[i] = life; this.base[i] = size; this.alpha[i] = alpha;
    this.g[i] = o.g ?? 0; this.drag[i] = o.drag ?? 0; this.grow[i] = o.grow ?? 0;
  }

  update(dt: number) {
    let n = 0;
    for (let was = 0; was < this.n; was++) {
      if (this.life[was] - dt <= 0) continue;
      const i = n++;
      if (i !== was) this.shift(was, i);
      const l = (this.life[i] -= dt), j = i * 3;
      const k = Math.exp(-this.drag[i] * dt);
      this.vel[j] *= k; this.vel[j + 2] *= k; this.vel[j + 1] = this.vel[j + 1] * k + this.g[i] * dt;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      const u = l / this.max[i];
      this.size[i] = this.base[i] * (1 + this.grow[i] * (1 - u));
      this.col[i * 4 + 3] = this.alpha[i] * Math.min(1, u * 2.2);
    }
    this.n = n;
    this.points.visible = n > 0;
    if (!n) return;
    const g = this.points.geometry;
    g.setDrawRange(0, n);
    for (const k of ['position', 'aColor', 'aSize']) {
      const a = g.attributes[k] as THREE.BufferAttribute;
      a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true;
    }
  }
  /** Move particle `k` down into place `i`. */
  private shift(k: number, i: number) {
    for (const a of [this.life, this.max, this.g, this.drag, this.grow, this.base, this.alpha]) a[i] = a[k];
    for (let q = 0; q < 3; q++) { this.pos[i * 3 + q] = this.pos[k * 3 + q]; this.vel[i * 3 + q] = this.vel[k * 3 + q]; }
    for (let q = 0; q < 4; q++) this.col[i * 4 + q] = this.col[k * 4 + q];
  }
}

const R = (a: number, b: number) => a + Math.random() * (b - a);
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const SMOKE: [number, number, number] = [0.05, 0.04, 0.03], PALE: [number, number, number] = [0.75, 0.68, 0.5];
const BRINE: [number, number, number] = [0.1, 0.3, 0.4];
const FOAM: [number, number, number] = [1, 0.95, 0.8], FIRE: [number, number, number] = [3.2, 1.5, 0.3], SPARK: [number, number, number] = [4, 3, 1.4];

export class Fx {
  group = new THREE.Group();
  private soft = new Pool(false);
  private glow = new Pool(true, 1400);
  /** Wind drift applied to smoke, in world units per second. */
  wind = v3(0.35, 0, 0.12);

  constructor() { this.group.add(this.soft.points, this.glow.points); }
  setScale(s: number) { this.soft.setScale(s); this.glow.setScale(s); }
  update(dt: number) { this.soft.update(dt); this.glow.update(dt); }

  private smoke(p: V, n: number, spread: number, rise: number, size: number, life: number, c = SMOKE, alpha = 0.55) {
    for (let i = 0; i < n; i++) this.soft.emit(p.clone().add(v3(R(-spread, spread), R(0, spread), R(-spread, spread))),
      v3(R(-0.3, 0.3) + this.wind.x, R(rise * 0.5, rise), R(-0.3, 0.3) + this.wind.z), R(life * 0.6, life), R(size * 0.6, size), c, alpha, { drag: 0.9, grow: 1.6 });
  }

  /** A gun going off. */
  muzzle(p: V) {
    for (let i = 0; i < 8; i++) this.glow.emit(p, v3(R(-1.5, 1.5), R(0, 1.5), R(-1.5, 1.5)), R(0.08, 0.2), R(0.5, 0.9), FIRE, 1, { drag: 4 });
    this.smoke(p, 9, 0.12, 0.9, 0.55, 1.5, PALE, 0.5);
  }
  trail(p: V) { this.soft.emit(p, v3(R(-0.1, 0.1), R(0, 0.2), R(-0.1, 0.1)), 0.5, 0.22, SMOKE, 0.35, { grow: 1.2 }); }

  /** A shot falling into the sea: a column of water. */
  water(p: V) {
    for (let i = 0; i < 34; i++) this.soft.emit(p.clone().add(v3(R(-0.12, 0.12), 0, R(-0.12, 0.12))), v3(R(-0.7, 0.7), R(2.5, 6), R(-0.7, 0.7)), R(0.5, 0.95), R(0.14, 0.3), FOAM, 0.9, { g: -11, drag: 0.6 });
    for (let i = 0; i < 12; i++) this.soft.emit(p, v3(R(-1.6, 1.6), R(0.2, 0.8), R(-1.6, 1.6)), R(0.4, 0.7), R(0.12, 0.2), FOAM, 0.7, { g: -3, drag: 2 });
  }
  /** A shot striking home: fire, splinters and smoke. */
  explosion(p: V) {
    for (let i = 0; i < 26; i++) this.glow.emit(p, v3(R(-2.4, 2.4), R(0.5, 3.4), R(-2.4, 2.4)), R(0.25, 0.55), R(0.3, 0.75), FIRE, 1, { drag: 3, g: -2 });
    for (let i = 0; i < 16; i++) this.soft.emit(p, v3(R(-2.6, 2.6), R(2, 5), R(-2.6, 2.6)), R(0.5, 1), R(0.07, 0.13), [0.12, 0.08, 0.04], 1, { g: -11 });
    this.smoke(p, 16, 0.2, 1.5, 0.8, 2.2);
  }
  /**
   * The powder magazine going up as a ship is lost: a white-hot flash, a fireball in two stages, a burst of black
   * smoke, burning splinters thrown high and a ring of spray racing out over the water. `k` scales it to the ship.
   */
  blast(p: V, k: number) {
    const HOT: [number, number, number] = [7, 5.6, 3.2], RED: [number, number, number] = [3, 0.85, 0.18];
    for (let i = 0; i < 16; i++) this.glow.emit(p, v3(R(-0.6, 0.6), R(0, 1), R(-0.6, 0.6)), R(0.1, 0.2), R(1.2, 2.0) * k, HOT, 1, { grow: 0.8 });
    for (let i = 0; i < 70; i++) {
      const a = R(0, Math.PI * 2), sp = R(1.2, 4.2) * k;
      this.glow.emit(p.clone().add(v3(R(-0.2, 0.2), R(0, 0.3), R(-0.2, 0.2))), v3(Math.cos(a) * sp, R(1, 4.5) * k, Math.sin(a) * sp), R(0.45, 0.9), R(0.6, 1.25) * k, FIRE, 1, { drag: 2.6, g: 1.2, grow: 1.1 });
    }
    for (let i = 0; i < 40; i++) this.glow.emit(p.clone().add(v3(R(-0.4, 0.4), R(0.2, 0.8), R(-0.4, 0.4))), v3(R(-0.8, 0.8), R(1.2, 2.6) * k, R(-0.8, 0.8)), R(0.9, 1.5), R(0.7, 1.3) * k, RED, 0.85, { drag: 1.4, grow: 0.9 });
    for (let i = 0; i < 46; i++) {
      const a = R(0, Math.PI * 2), sp = R(0.6, 2.4) * k;
      this.soft.emit(p.clone().add(v3(R(-0.3, 0.3), R(0.2, 0.9), R(-0.3, 0.3))), v3(Math.cos(a) * sp + this.wind.x, R(0.8, 2.6) * k, Math.sin(a) * sp + this.wind.z), R(2.6, 4.8), R(1.0, 1.9) * k, SMOKE, 0.72, { drag: 1.1, grow: 2.4 });
    }
    for (let i = 0; i < 46; i++) this.glow.emit(p, v3(R(-4, 4) * k, R(3, 8) * k, R(-4, 4) * k), R(1, 2), R(0.07, 0.15), SPARK, 1, { g: -9, drag: 0.3 });
    for (let i = 0; i < 60; i++) {
      const a = R(0, Math.PI * 2), sp = R(2.6, 5) * k;
      this.soft.emit(p.clone().setY(0.12), v3(Math.cos(a) * sp, R(0.3, 1.8), Math.sin(a) * sp), R(0.5, 1), R(0.18, 0.36), FOAM, 0.85, { g: -6, drag: 1.8 });
    }
  }
  /** Drawn over the darkened picture while a great blast is on. */
  over(on: boolean) { this.soft.points.renderOrder = on ? 23 : 0; this.glow.points.renderOrder = on ? 25 : 0; }
  /** The burning splinters and the low skirt of smoke of a great blast (its fire is drawn by the Finale). */
  wreckage(p: V, k: number) {
    for (let i = 0; i < 90; i++) this.glow.emit(p, v3(R(-3.4, 3.4) * k, R(3, 8) * k, R(-3.4, 3.4) * k), R(1, 2.4), R(0.06, 0.15), SPARK, 1, { g: -9, drag: 0.35 });
    for (let i = 0; i < 40; i++) {
      const a = R(0, Math.PI * 2), sp = R(1, 3) * k;
      this.soft.emit(p.clone().setY(0.2), v3(Math.cos(a) * sp + this.wind.x, R(0.2, 0.9), Math.sin(a) * sp + this.wind.z), R(2, 4), R(0.6, 1.2), SMOKE, 0.45, { drag: 1.3, grow: 2 });
    }
  }
  /** Timber giving way: splinters and dust, no fire. */
  splinters(p: V, n: number, k: number) {
    for (let i = 0; i < n; i++) this.soft.emit(p.clone().add(v3(R(-0.25, 0.25), R(0, 0.2), R(-0.25, 0.25))), v3(R(-2.4, 2.4) * k, R(1.5, 5) * k, R(-2.4, 2.4) * k), R(0.5, 1.2), R(0.05, 0.13), Math.random() < 0.5 ? [0.3, 0.19, 0.09] : [0.1, 0.06, 0.03], 1, { g: -10 });
    this.smoke(p, Math.ceil(n / 6), 0.3, 0.8, 0.6 * k, 1.2, [0.3, 0.24, 0.16], 0.35);
  }
  /** One jet of the wall of water a great blast throws up. */
  curtain(p: V, k: number) {
    const a = R(0, Math.PI * 2), out = R(0.4, 1.7) * k, up = R(3, 7.5) * k;
    for (let i = 0; i < 3; i++) this.soft.emit(p, v3(Math.cos(a) * out, up * (1 - i * 0.12), Math.sin(a) * out), R(0.9, 1.5), R(0.12, 0.3), FOAM, 0.85, { g: -9, drag: 0.5 });
  }
  /** Embers thrown up that float down slowly over the water. */
  embers(p: V, n: number, k: number) {
    for (let i = 0; i < n; i++) this.glow.emit(p.clone().add(v3(R(-0.3, 0.3), R(0, 0.4), R(-0.3, 0.3))), v3(R(-1.6, 1.6) * k, R(1, 3) * k, R(-1.6, 1.6) * k), R(1.6, 4.2), R(0.05, 0.12), Math.random() < 0.6 ? SPARK : FIRE, 1, { g: -1.7, drag: 0.8 });
  }
  /** One frame of the smoke that hangs over the place a ship blew up; `s` fades from 1 to 0. */
  plume(p: V, dt: number, s: number) {
    if (Math.random() < dt * 16 * s) this.soft.emit(p.clone().add(v3(R(-0.3, 0.3), R(0, 0.4), R(-0.3, 0.3))), v3(this.wind.x * 1.5 + R(-0.15, 0.15), R(0.9, 1.6), this.wind.z * 1.5 + R(-0.15, 0.15)), R(2.5, 4), R(0.8, 1.4), SMOKE, 0.5 * s + 0.1, { drag: 0.4, grow: 2 });
    if (Math.random() < dt * 10 * s) this.glow.emit(p.clone().add(v3(R(-0.4, 0.4), 0, R(-0.4, 0.4))), v3(R(-0.2, 0.2), R(0.6, 1.4), R(-0.2, 0.2)), R(0.3, 0.6), R(0.25, 0.5), FIRE, 0.8, { drag: 1 });
  }
  /** One frame of steam pouring from a sinking ironclad's boilers; `s` fades with her. */
  steam(p: V, dt: number, s: number) {
    if (Math.random() < dt * 30 * s) this.soft.emit(p.clone().add(v3(R(-0.3, 0.3), 0, R(-0.3, 0.3))), v3(R(-0.3, 0.3) + this.wind.x, R(1.6, 3), R(-0.3, 0.3) + this.wind.z), R(1, 1.8), R(0.3, 0.6), [0.92, 0.9, 0.86], 0.3, { drag: 0.8, grow: 2.4 });
  }
  /** One frame of the foam whirling where a ship has just gone under. */
  whirl(p: V, dt: number, r: number) {
    for (let i = 0; i < 3; i++) if (Math.random() < dt * 24) {
      const a = R(0, Math.PI * 2), rr = R(0.4, 1) * r, sp = R(0.8, 1.6);
      this.soft.emit(p.clone().add(v3(Math.cos(a) * rr, 0.02, Math.sin(a) * rr)), v3(-Math.sin(a) * sp - Math.cos(a) * 0.5, 0, Math.cos(a) * sp - Math.sin(a) * 0.5), R(0.6, 1.1), R(0.1, 0.2), FOAM, 0.8, { drag: 1.2 });
    }
  }
  /** A burning splinter in flight leaves sparks and a thread of smoke. */
  spark(p: V) {
    this.glow.emit(p, v3(R(-0.2, 0.2), R(0, 0.3), R(-0.2, 0.2)), R(0.15, 0.3), R(0.12, 0.22), FIRE, 0.9);
    if (Math.random() < 0.4) this.soft.emit(p, v3(0, R(0.1, 0.3), 0), R(0.5, 0.9), R(0.15, 0.25), SMOKE, 0.35, { grow: 1.5 });
  }
  /** A piece of wreckage dropping into the sea. */
  splashSmall(p: V) {
    for (let i = 0; i < 12; i++) this.soft.emit(p.clone().add(v3(R(-0.06, 0.06), 0, R(-0.06, 0.06))), v3(R(-0.5, 0.5), R(1.4, 3), R(-0.5, 0.5)), R(0.35, 0.6), R(0.08, 0.16), FOAM, 0.85, { g: -10, drag: 0.6 });
  }
  /** Spray blown off the crest of a storm wave. */
  spray(p: V) {
    for (let i = 0; i < 9; i++) this.soft.emit(p.clone().add(v3(R(-0.15, 0.15), 0, R(-0.25, 0.25))), v3(R(0.6, 1.9), R(0.5, 1.5), R(-0.2, 0.3)), R(0.3, 0.6), R(0.05, 0.12), FOAM, 0.75, { g: -5, drag: 0.8 });
  }
  /** A shot glancing off iron: a shower of sparks. */
  clang(p: V) {
    for (let i = 0; i < 26; i++) this.glow.emit(p, v3(R(-3.5, 3.5), R(1, 4.5), R(-3.5, 3.5)), R(0.2, 0.5), R(0.08, 0.16), SPARK, 1, { g: -12 });
    this.smoke(p, 4, 0.1, 0.6, 0.4, 0.8, PALE, 0.35);
  }
  /** One frame of a burning section. */
  ember(p: V, dt: number) {
    if (Math.random() < dt * 14) this.glow.emit(p.clone().add(v3(R(-0.1, 0.1), 0, R(-0.1, 0.1))), v3(R(-0.15, 0.15), R(0.5, 1.2), R(-0.15, 0.15)), R(0.25, 0.5), R(0.16, 0.34), FIRE, 0.9, { drag: 1 });
    if (Math.random() < dt * 5) this.smoke(p.clone().setY(p.y + 0.3), 1, 0.05, 0.9, 0.5, 1.8);
    if (Math.random() < dt * 2) this.glow.emit(p, v3(R(-0.4, 0.4), R(1, 2), R(-0.4, 0.4)), R(0.5, 1), 0.06, SPARK, 1, { g: -1 });
  }
  /** Iron turning a ball: a fan of sparks thrown the way it goes. */
  glance(p: V, way: V) {
    for (let i = 0; i < 46; i++) { const sp = R(2, 7); this.glow.emit(p, v3(way.x * sp + R(-1.2, 1.2), R(0.6, 4), way.z * sp + R(-1.2, 1.2)), R(0.25, 0.7), R(0.07, 0.16), SPARK, 1, { g: -10, drag: 0.6 }); }
    for (let i = 0; i < 6; i++) this.glow.emit(p, v3(0, 0.2, 0), R(0.08, 0.16), R(0.7, 1.1), SPARK, 1);
  }
  /** One frame of the spray where water from a holed hull falls on the sea at `p`; `k` is stronger just after the blow. */
  leak(p: V, out: V, dt: number, k: number) {
    for (let n = dt * 26 * k + Math.random(); n >= 1; n--) this.soft.emit(p.clone().add(v3(R(-0.09, 0.09), 0, R(-0.09, 0.09))), v3(out.x * R(0.1, 0.7) + R(-0.35, 0.35), R(0.5, 1.3), out.z * R(0.1, 0.7) + R(-0.35, 0.35)), R(0.25, 0.42), R(0.05, 0.11), FOAM, 0.85, { g: -6 });
  }
  /** One frame of the sea boiling over a square where an unseen ship was holed: air and splinters coming up. */
  well(p: V, dt: number) {
    if (Math.random() < dt * 22) this.soft.emit(p.clone().add(v3(R(-0.28, 0.28), 0, R(-0.28, 0.28))), v3(R(-0.2, 0.2), R(0.4, 1), R(-0.2, 0.2)), R(0.3, 0.5), R(0.07, 0.15), Math.random() < 0.3 ? BRINE : FOAM, 0.85, { g: -3.5 });
    if (Math.random() < dt * 1.5) this.soft.emit(p, v3(R(-0.5, 0.5), R(0.9, 1.5), R(-0.5, 0.5)), R(0.5, 0.8), R(0.06, 0.1), [0.12, 0.08, 0.04], 1, { g: -4 });
  }
  /** One frame of a steam funnel. */
  funnel(p: V, dt: number) { if (Math.random() < dt * 7) this.smoke(p, 1, 0.03, 0.7, 0.36, 2.4, SMOKE, 0.45); }
  bubbles(p: V, dt: number) { if (Math.random() < dt * 16) this.soft.emit(p.clone().add(v3(R(-0.8, 0.8), 0, R(-0.3, 0.3))), v3(0, R(0.2, 0.7), 0), R(0.4, 0.9), R(0.08, 0.16), FOAM, 0.8); }
  coins(p: V) { for (let i = 0; i < 22; i++) this.glow.emit(p, v3(R(-1, 1), R(2, 4.5), R(-1, 1)), R(0.5, 0.9), R(0.1, 0.18), [2.6, 1.8, 0.4], 1, { g: -9 }); }
}
