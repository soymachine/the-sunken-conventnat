// A hull holed below the waterline: a torn hole in her side, the water she cannot hold pouring from it in one falling
// stream, and the froth where that meets the sea. Over a ship that is not seen, only the froth. Geometry and
// materials are shared by every breach; nothing here is freed.
import * as THREE from 'three';
import { NOISE, noiseTexture } from './noise';

const uT = { value: 0 }, uNoise = { value: noiseTexture() };
const base = { transparent: true, depthWrite: false, side: THREE.DoubleSide };

/** How high the hole stands over the sea, and how far from the hull the stream falls. */
export const HOLE_Y = 0.2, REACH = 0.42;

/** The stream: a curved sheet along the path of falling water. x lies along the hull, z points away from it. */
function sheet() {
  const L = 14, W = 8, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= L; i++) for (let j = 0; j <= W; j++) {
    const t = i / L, a = (j / W - 0.5) * Math.PI, r = 0.075 + 0.05 * t;
    pos.push(Math.sin(a) * r, -(HOLE_Y + 0.05) * (0.1 * t + 0.9 * t * t) + Math.cos(a) * r * 0.45, REACH * t + Math.cos(a) * r * 0.55);
    uv.push(j / W, t);
  }
  for (let i = 0; i < L; i++) for (let j = 0; j < W; j++) { const a = i * (W + 1) + j, b = a + W + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}
/** The hole: a torn edge, a hair proud of the planks. */
function hole(r: number, seed: number) {
  const s = new THREE.Shape(), n = 13;
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, q = r * (i % 2 ? 0.72 : 1.05 + 0.25 * Math.sin(i * 7.3 + seed)); s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q * 1.25, Math.sin(a) * q); }
  return new THREE.ShapeGeometry(s);
}
const V = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const STREAM_F = /* glsl */ `
uniform float uT; varying vec2 vUv;
${NOISE}
void main() {
  float x = vUv.x - 0.5, t = vUv.y;
  // Falling water runs faster the further it has fallen, and tears into strands as it does.
  float run = sqrt(t + 0.05) * 5.0 - uT * 4.2;
  float strand = noise(vec2(vUv.x * 9.0 + 40.0, run * 0.9 + 100.0)), fine = noise(vec2(vUv.x * 21.0 + 7.0, run * 2.2 + 50.0));
  float gush = 0.8 + 0.2 * noise(vec2(uT * 1.7 + 3.0, 5.0));
  float edge = abs(x) * 2.0 / gush + (strand - 0.5) * (0.25 + 0.6 * t);
  float a = smoothstep(0.95, 0.8, edge) * smoothstep(0.1, 0.2, fine + 1.0 - t * 1.05);
  if (a < 0.05) discard;
  float s = 0.55 + (strand - 0.5) * 1.1 + (fine - 0.5) * 0.7 + t * 0.22 - x * 0.35;
  vec3 c = s > 0.68 ? vec3(1.08, 1.03, 0.9) : s > 0.46 ? vec3(0.66, 0.74, 0.68) : s > 0.3 ? vec3(0.32, 0.45, 0.43) : vec3(0.12, 0.22, 0.24);
  gl_FragColor = vec4(c, a * 0.96);
  #include <colorspace_fragment>
}`;
const FROTH_F = /* glsl */ `
uniform float uT, uWell; varying vec2 vUv;
${NOISE}
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p), an = atan(p.y, p.x);
  if (r > 1.0) discard;
  // Rings of broken foam spreading outwards, thinning as they go, round a middle that boils.
  float n = noise(p * 5.0 + vec2(uT * 0.7, -uT * 0.5) + 30.0), lace = noise(p * 11.0 - uT * 0.9 + 60.0);
  float wave = fract(r * 2.2 - uT * 0.55 + (n - 0.5) * 0.35);
  float ring = smoothstep(0.0, 0.12, wave) * smoothstep(0.42, 0.16, wave) * (1.0 - r);
  float boil = smoothstep(0.52, 0.15, r + (n - 0.5) * 0.55);
  float a = max(ring * 1.3 * step(0.4, lace), boil * smoothstep(0.36, 0.5, lace + n * 0.35));
  float deep = smoothstep(0.75, 0.2, r + (n - 0.5) * 0.3) * mix(0.3, 0.62, uWell);
  float all = max(a, deep);
  if (all < 0.03) discard;
  gl_FragColor = vec4(mix(vec3(0.07, 0.15, 0.16), vec3(1.05, 1.0, 0.86), clamp(a, 0.0, 1.0)), all);
  #include <colorspace_fragment>
}`;
const froth = (well: number) => new THREE.ShaderMaterial({ ...base, uniforms: { uT, uNoise, uWell: { value: well } }, vertexShader: V, fragmentShader: FROTH_F });
const G = { sheet: sheet(), hole: hole(0.105, 1), rim: hole(0.15, 2.4), froth: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2) };
const M = {
  stream: new THREE.ShaderMaterial({ ...base, uniforms: { uT, uNoise }, vertexShader: V, fragmentShader: STREAM_F }),
  hole: new THREE.MeshBasicMaterial({ color: 0x050302, side: THREE.DoubleSide }), rim: new THREE.MeshBasicMaterial({ color: 0x6b4a26, side: THREE.DoubleSide }),
  froth: froth(0), well: froth(1),
};
export const breachTime = (t: number) => { uT.value = t; };

/** A breach in a hull's side, to be set at the point struck; `iron`: plate tears dark, timber pale. */
export function breach(iron: boolean): THREE.Group {
  const g = new THREE.Group();
  const rim = new THREE.Mesh(G.rim, iron ? M.hole : M.rim), h = new THREE.Mesh(G.hole, M.hole), s = new THREE.Mesh(G.sheet, M.stream);
  rim.position.z = 0.012; h.position.z = 0.02; s.position.z = 0.01; s.renderOrder = 3;
  g.add(rim, h, s);
  return g;
}
/** Froth on the sea, `size` squares across; `well`: the sea itself boiling over an unseen ship. */
export function foam(size: number, well = false): THREE.Mesh {
  const m = new THREE.Mesh(G.froth, well ? M.well : M.froth);
  m.scale.setScalar(size); m.renderOrder = 2;
  return m;
}
