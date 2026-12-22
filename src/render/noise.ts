// Smooth noise for the shaders, read from one small texture: a single fetch in place of four hashed corners.
import * as THREE from 'three';

const S = 256;
let tex: THREE.DataTexture | null = null;
/** A lattice of random values, shared by every shader that uses NOISE. */
export function noiseTexture(): THREE.DataTexture {
  if (tex) return tex;
  const d = new Uint8Array(S * S);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 256;
  tex = new THREE.DataTexture(d, S, S, THREE.RedFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
/** GLSL: noise(p), value noise with smoothed corners; the texture's own filtering does the blending. */
export const NOISE = /* glsl */ `
uniform sampler2D uNoise;
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  return texture2D(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0).r;
}`;
