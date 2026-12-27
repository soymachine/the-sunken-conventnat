// The phone plays smaller copies of the recordings: they must be copies of what is there now, and the installed game
// must find its icons. When this fails, run tools/phone-assets.py and commit what it writes.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';

const pub = new URL('../../public/', import.meta.url).pathname;
const sha = (f) => createHash('sha1').update(readFileSync(f)).digest('hex');

test('every recording has an up-to-date copy for the phone', () => {
  const index = JSON.parse(readFileSync(pub + 'sfx/phone.json', 'utf8'));
  const all = readdirSync(pub + 'sfx').filter((f) => /\.(mp3|wav)$/.test(f)).sort();
  expect(Object.keys(index).sort()).toEqual(all);
  for (const f of all) { expect(index[f].of, f).toBe(sha(`${pub}sfx/${f}`)); expect(existsSync(`${pub}sfx/${index[f].file}`), f).toBe(true); }
});

test('the manifest is sound and its icons are there', () => {
  const m = JSON.parse(readFileSync(pub + 'manifest.webmanifest', 'utf8'));
  expect(m.display).toBe('standalone');
  for (const i of m.icons) {
    const png = readFileSync(pub + i.src.slice(1));
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(i.sizes);
  }
});
