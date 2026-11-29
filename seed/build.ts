/**
 * Genera seed/seed.generated.sql y seed/.demo-credentials.
 * Reutiliza las contraseñas existentes si el archivo de credenciales ya existe.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSeed, DEMO_EMAILS } from './data';

const DIR = dirname(fileURLToPath(import.meta.url));
const CRED = join(DIR, '.demo-credentials');
const OUT = join(DIR, 'seed.generated.sql');

type Key = keyof typeof DEMO_EMAILS;
const gen = () => randomBytes(9).toString('base64url');

let passwords: Record<Key, string> = { admin: gen(), free: gen(), pro: gen(), provider: gen() };
if (existsSync(CRED)) {
  const lines = readFileSync(CRED, 'utf8').split('\n');
  const found: Partial<Record<Key, string>> = {};
  for (const k of Object.keys(DEMO_EMAILS) as Key[]) {
    const line = lines.find((l) => l.startsWith(DEMO_EMAILS[k] + ' '));
    if (line) found[k] = line.split(/\s+/)[1];
  }
  passwords = { ...passwords, ...found };
}
if (process.env.DEMO_PASSWORD) {
  passwords = { admin: process.env.DEMO_PASSWORD, free: process.env.DEMO_PASSWORD, pro: process.env.DEMO_PASSWORD, provider: process.env.DEMO_PASSWORD };
}

const stmts = await buildSeed({ passwords });
writeFileSync(OUT, stmts.map((s) => s + ';').join('\n') + '\n');
// Con DEMO_PASSWORD (tests/e2e) no se toca el archivo de credenciales reales.
if (!process.env.DEMO_PASSWORD) writeFileSync(
  CRED,
  ['# Credenciales demo (NO commitear). email contraseña', ...(Object.keys(DEMO_EMAILS) as Key[]).map((k) => `${DEMO_EMAILS[k]} ${passwords[k]}`)].join('\n') + '\n',
);
console.log(`Seed: ${stmts.length} sentencias → seed/seed.generated.sql`);
console.log('Credenciales en seed/.demo-credentials');
