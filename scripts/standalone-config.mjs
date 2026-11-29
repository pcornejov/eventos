// Genera wrangler.standalone.jsonc: misma config, sin Static Assets (embebidos) y,
// si NO_R2=1, sin binding R2.
import { readFileSync, writeFileSync } from 'node:fs';
let s = readFileSync('wrangler.jsonc', 'utf8');
s = s.replace('"main": "worker/index.ts"', '"main": "worker/standalone.ts"');
s = s.replace(/\s*"assets":\s*\{[^}]*\},?/, '');
if (process.env.NO_R2 === '1') s = s.replace(/\s*"r2_buckets":\s*\[[^\]]*\],?/, '');
writeFileSync('wrangler.standalone.jsonc', s);
