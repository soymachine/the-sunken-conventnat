// Before a deploy: refuse to publish a build that cannot reach Firebase. Without these settings the game still
// builds, but online play is switched off and the port says "Online rooms need a Firebase project".
// Reads the environment (GitHub Actions) and .env.local / .env.production.local (a computer), as Vite does.
import { existsSync, readFileSync } from 'node:fs';

const NEEDED = ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID', 'VITE_FIREBASE_DATABASE_URL'];
const found = {};
for (const f of ['.env', '.env.local', '.env.production', '.env.production.local']) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && m[2]) found[m[1]] = m[2];
  }
}
for (const k of NEEDED) if (process.env[k]) found[k] = process.env[k];
if (found.VITE_FIREBASE_EMULATOR) {
  console.error('check-env: VITE_FIREBASE_EMULATOR is set: this build would talk to the local emulators. Remove it before deploying.');
  process.exit(1);
}
const missing = NEEDED.filter((k) => !found[k]);
if (missing.length) {
  console.error(`check-env: missing ${missing.join(', ')}.\n` +
    '  On a computer: copy .env.example to .env.local and fill it in (docs/FIREBASE_SETUP.md, step 2).\n' +
    '  On GitHub Actions: add them as repository secrets (docs/FIREBASE_SETUP.md, "Publicación automática").');
  process.exit(1);
}
console.log('check-env: Firebase settings present for project', found.VITE_FIREBASE_PROJECT_ID);
