// The great moments of a lost enemy ship: billowing fire drawn in flat inks, the pressure wave racing over the
// water, the light it throws on the sea, and the veil that darkens or whitens the whole picture. Everything here
// is made once, hidden, and used again for every ship, so nothing is built or compiled at the moment of the blast.
import * as THREE from 'three';
import { NOISE, noiseTexture } from './noise';
import { waveH } from './sea';

const BALL_V = /* glsl */ `
uniform float uSize, uPull;
varying vec2 vP;
void main() {
  vP = position.xy * 2.0;
  vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  mv.xy += position.xy * 2.0 * uSize;
  gl_Position = projectionMatrix * mv;
  // Water stands behind what it throws up but in front of the sea: its depth is taken a little nearer the eye.
  if (uPull > 0.0) { vec4 c = projectionMatrix * (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0) + vec4(0.0, 0.0, uPull, 0.0)); gl_Position.z = c.z / c.w * gl_Position.w; }
}`;
const BALL_F = /* glsl */ `
uniform float uAge, uSeed, uSoot, uWater;
varying vec2 vP;
${NOISE}
float fbm(vec2 p) { return 0.52 * noise(p) + 0.28 * noise(p * 2.1 + 7.3) + 0.2 * noise(p * 4.3 + 3.1); }
void main() {
  float r = length(vP);
  if (r > 1.0) discard;
  vec2 q = vP * 2.1 + uSeed * 17.0;
  // The fire rolls outwards and up, folding over itself.
  vec2 w = vec2(fbm(q + vec2(0.0, -uAge * 1.7)), fbm(q + vec2(5.2, 1.3 - uAge * 1.1)));
  float n = fbm(q * 0.9 + w * 2.4 - vP * uAge * 1.2);
  float edge = r + (n - 0.5) * 0.95;
  // At the end holes open in it and it comes apart.
  float lim = 0.78 - 0.95 * smoothstep(0.5, 1.0, uAge);
  float a = smoothstep(lim, lim - 0.07, edge);
  if (a < 0.01 && uWater < 0.5) discard;
  float heat = 1.12 - uAge * (1.25 + uSoot) - r * 0.42 + (n - 0.5) * 1.5;
  // Soot, lit from the upper left and hatched like the engravings.
  float lump = fbm(q * 0.9 + w * 2.4 - vP * uAge * 1.2 + vec2(0.16, -0.16)) - n;
  float lit = 0.5 + lump * 5.0;
  vec3 c = mix(vec3(0.03, 0.022, 0.016), vec3(0.115, 0.088, 0.062), step(0.5, lit) * 0.6 + step(0.72, lit) * 0.4);
  if (lit < 0.5) c *= 0.72 + 0.28 * step(0.5, fract((gl_FragCoord.x + gl_FragCoord.y) / 5.0));
  if (heat > 0.18) c = vec3(0.42, 0.07, 0.02);
  if (heat > 0.32) c = vec3(1.25, 0.28, 0.04);
  if (heat > 0.5) c = vec3(2.3, 0.95, 0.14);
  if (heat > 0.72) c = vec3(3.2, 2.1, 0.6);
  if (heat > 0.95) c = vec3(4.2, 3.7, 2.4);
  // The same billows as water: foam where it is young, bottle green in the hollows.
  if (uWater > 0.5) {
    // Drawn in upright strokes, as spray hangs and falls: torn at the top, bright above and in shadow beneath.
    float lean = vP.x * (1.0 - 0.35 * vP.y), stroke = noise(vec2(lean * 8.0 + n * 2.0 + uSeed * 90.0 + 20.0, vP.y * 1.5 + uAge * 3.0 + 20.0));
    float ragged = length(vP * vec2(1.12, 0.95)) + (stroke - 0.5) * (0.35 + 0.35 * max(0.0, vP.y)) + (n - 0.5) * 0.7;
    a = smoothstep(lim, lim - 0.08, ragged) * (1.0 - 0.25 * uAge);
    if (a < 0.01) discard;
    float shade = 0.6 + 0.4 * vP.y - 0.15 * vP.x + (stroke - 0.5) * 0.7 + (n - 0.5) * 0.9 - uAge * 0.12;
    c = shade > 0.62 ? vec3(1.08, 1.03, 0.9) : shade > 0.42 ? vec3(0.72, 0.76, 0.66) : shade > 0.24 ? vec3(0.4, 0.5, 0.45) : vec3(0.19, 0.29, 0.27);
  }
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`;
const FLAT_V = /* glsl */ `varying vec2 vP; void main() { vP = position.xz * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const RING_F = /* glsl */ `
uniform float uAge, uSeed, uR;
varying vec2 vP;
${NOISE}
void main() {
  float r = length(vP);
  if (r > 1.0) discard;
  float an = atan(vP.y, vP.x), n = noise(vec2(an * 9.0 + uSeed * 9.0 + 60.0, r * 14.0 - uAge * 9.0));
  // A crest of broken foam, a dark trough behind it and a lighter second swell.
  float at = 0.9, wide = min(0.09, (0.34 * (1.0 - uAge) + 0.12) / uR);
  float crest = smoothstep(wide, wide * 0.35, abs(r - at + (n - 0.5) * min(0.07, 0.4 / uR)));
  float trough = smoothstep(0.16, 0.0, abs(r - at + 0.17));
  float second = smoothstep(min(0.035, 0.18 / uR), 0.005, abs(r - at + 0.3 + (n - 0.5) * 0.05)) * step(0.45, n);
  float fade = pow(1.0 - uAge, 1.3);
  // The crest is broken by fine strokes that run outwards, as an engraver would cut it.
  float cut = noise(vec2(an * 46.0 + 300.0, r * 5.0 - uAge * 3.0 + uSeed * 40.0));
  float a = max(max(crest * smoothstep(0.28, 0.5, cut + (1.0 - uAge) * 0.25), second * 0.55), trough * 0.35) * fade;
  if (a < 0.01) discard;
  vec3 c = mix(vec3(0.05, 0.04, 0.03), vec3(1.5, 1.3, 0.95), max(crest, second));
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`;
const GLOW_F = /* glsl */ `
uniform float uAmt; uniform vec3 uCol;
varying vec2 vP;
void main() {
  float k = max(0.0, 1.0 - length(vP));
  gl_FragColor = vec4(uCol * k * k * k * uAmt, 1.0);
  #include <colorspace_fragment>
}`;
const VEIL_F = /* glsl */ `
uniform float uDark; uniform vec3 uFlash;
void main() { gl_FragColor = vec4(vec3(0.006, 0.008, 0.012) * uDark + uFlash, uDark); }`;

interface Ball { m: THREE.Mesh; u: Record<string, THREE.IUniform>; wait: number; age: number; dur: number; size: number; rise: number; fall: number; on: boolean }
interface Ring { m: THREE.Mesh; u: Record<string, THREE.IUniform>; age: number; dur: number; to: number; on: boolean }

export class Finale {
  group = new THREE.Group();
  private balls: Ball[] = [];
  private rings: Ring[] = [];
  private glow: THREE.Mesh; private glowU = { uAmt: { value: 0 }, uCol: { value: new THREE.Color() } };
  private veil: THREE.Mesh; private veilU = { uDark: { value: 0 }, uFlash: { value: new THREE.Color(0, 0, 0) } };
  private fire = 0; private fireFade = 1;
  private flash = 0;
  private dark = 0; private darkTo = 0; private darkRate = 4;

  constructor() {
    const quad = new THREE.PlaneGeometry(1, 1), flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), noise = { value: noiseTexture() };
    const add = (geo: THREE.BufferGeometry, mat: THREE.ShaderMaterial, order: number) => {
      const m = new THREE.Mesh(geo, mat);
      m.frustumCulled = false; m.visible = false; m.renderOrder = order; this.group.add(m); return m;
    };
    const base = { transparent: true, depthWrite: false, depthTest: false };
    // Two triangles over the whole picture, whatever the camera sees.
    this.veil = add(quad, new THREE.ShaderMaterial({ ...base, uniforms: this.veilU, vertexShader: 'void main() { gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }', fragmentShader: VEIL_F,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), 20);
    this.glow = add(new THREE.PlaneGeometry(1, 1, 36, 36).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ ...base, uniforms: this.glowU, vertexShader: FLAT_V, fragmentShader: GLOW_F, blending: THREE.AdditiveBlending }), 21);
    for (let i = 0; i < 4; i++) {
      const u = { uNoise: noise, uAge: { value: 0 }, uSeed: { value: Math.random() }, uR: { value: 1 } };
      this.rings.push({ m: add(flat, new THREE.ShaderMaterial({ ...base, uniforms: u, vertexShader: FLAT_V, fragmentShader: RING_F }), 22), u, age: 0, dur: 1, to: 1, on: false });
    }
    for (let i = 0; i < 34; i++) {
      const u = { uNoise: noise, uAge: { value: 0 }, uSeed: { value: Math.random() }, uSize: { value: 1 }, uSoot: { value: 0 }, uWater: { value: 0 }, uPull: { value: 0 } };
      this.balls.push({ m: add(quad, new THREE.ShaderMaterial({ ...base, uniforms: u, vertexShader: BALL_V, fragmentShader: BALL_F }), 24), u, wait: 0, age: 0, dur: 1, size: 1, rise: 0, fall: 0, on: false });
    }
  }

  /** A billow of fire: `size` is its full radius, `rise` how fast it climbs, `soot` how soon it turns to smoke.
   *  `water` makes it a billow of sea instead, and `fall` the pull that brings it down again. */
  ball(at: THREE.Vector3, size: number, dur: number, o: { wait?: number; rise?: number; soot?: number; water?: boolean; fall?: number } = {}) {
    const b = this.balls.find((x) => !x.on);
    if (!b) return;
    b.on = true; b.wait = o.wait ?? 0; b.age = 0; b.dur = dur; b.size = size; b.rise = o.rise ?? 0;
    b.u.uSeed.value = Math.random(); b.u.uSoot.value = o.soot ?? 0;
    b.fall = o.fall ?? 0; b.u.uWater.value = o.water ? 1 : 0; b.u.uPull.value = o.water ? 0.9 : 0;
    (b.m.material as THREE.Material).depthTest = !!o.water; b.m.renderOrder = o.water ? 22.5 : 24;
    b.m.position.copy(at);
  }
  /** The pressure wave over the water, out to `to` squares. */
  ring(at: THREE.Vector3, to: number, dur: number) {
    const r = this.rings.find((x) => !x.on);
    if (!r) return;
    r.on = true; r.age = 0; r.dur = dur; r.to = to; r.u.uSeed.value = Math.random();
    r.m.position.set(at.x, 0.14, at.z);
  }
  /** Firelight on the sea around `at`, dying over about `fade` seconds. */
  light(at: THREE.Vector3, size: number, amount: number, fade: number, c?: [number, number, number]) {
    // Firelight falls on everything; a light of another colour comes from under the sea, so ships stand dark against it.
    (this.glow.material as THREE.Material).depthTest = !!c;
    this.glowU.uCol.value.setRGB(...(c ?? [1, 0.42, 0.1]));
    this.glow.position.set(at.x, 0.13, at.z); this.glow.scale.setScalar(size * 2);
    this.fire = Math.max(this.fire, amount); this.fireFade = fade;
  }
  /** A white burst over the whole picture. */
  burst(amount: number) { this.flash = Math.max(this.flash, amount); }
  /** Darken everything but the fire to `amount` (0 none … 1 black), `rate` how quickly. */
  shade(amount: number, rate: number) { this.darkTo = amount; this.darkRate = rate; }
  /** Something of this is still to be seen. */
  get active() { return this.dark > 0.004 || this.flash > 0.004 || this.fire > 0.01 || this.balls.some((b) => b.on) || this.rings.some((r) => r.on); }

  clear() {
    for (const x of [...this.balls, ...this.rings]) { x.on = false; x.m.visible = false; }
    this.fire = this.flash = this.dark = this.darkTo = 0;
    this.veil.visible = this.glow.visible = false;
  }

  /** `dt` is the scene's time (slowed at the great moments), `real` the clock's. */
  update(dt: number, real: number, wind: THREE.Vector3, t: number) {
    this.dark += (this.darkTo - this.dark) * (1 - Math.exp(-real * this.darkRate));
    if (this.darkTo === 0 && this.dark < 0.004) this.dark = 0;
    this.flash = Math.max(0, this.flash * Math.exp(-real * 9) - real * 0.05);
    this.veil.visible = this.dark > 0 || this.flash > 0.004;
    this.veilU.uDark.value = this.dark;
    this.veilU.uFlash.value.setRGB(this.flash, this.flash * 0.86, this.flash * 0.6);
    this.fire *= Math.exp(-dt / this.fireFade);
    if (this.fire < 0.01) this.fire = 0;
    this.glow.visible = this.fire > 0;
    if (this.fire > 0) {
      // The light lies on the swell, just clear of it.
      const pos = this.glow.geometry.attributes.position as THREE.BufferAttribute, k = this.glow.scale.x, { x, z } = this.glow.position;
      for (let i = 0; i < pos.count; i++) pos.setY(i, waveH(x + pos.getX(i) * k, z + pos.getZ(i) * k, t) / k);
      pos.needsUpdate = true;
    }
    this.glowU.uAmt.value = this.fire * (0.88 + 0.12 * Math.random());
    for (const b of this.balls) {
      if (!b.on) continue;
      if (b.wait > 0) { b.wait -= dt; b.m.visible = false; continue; }
      b.age += dt;
      const u = b.age / b.dur;
      if (u >= 1) { b.on = false; b.m.visible = false; continue; }
      b.m.visible = true;
      // Bursts out at once, then swells slowly.
      b.u.uSize.value = b.size * (0.8 * (1 - Math.exp(-b.age * 14)) + 0.45 * u);
      b.u.uAge.value = u;
      b.m.position.y += (b.rise * (b.fall ? 1 : 1 - 0.65 * u) - b.fall * b.age) * dt;
      b.m.position.x += wind.x * dt * u; b.m.position.z += wind.z * dt * u;
    }
    for (const r of this.rings) {
      if (!r.on) continue;
      r.age += dt;
      const u = r.age / r.dur;
      if (u >= 1) { r.on = false; r.m.visible = false; continue; }
      r.m.visible = true;
      const R = r.to * (1 - (1 - u) ** 2.2) + 0.01;
      r.m.scale.setScalar(2 * R); r.u.uR.value = R;
      r.u.uAge.value = u;
    }
  }
}
