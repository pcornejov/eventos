// Genera un módulo con los archivos de dist/client embebidos (base64) para el
// deploy "standalone" (sin Workers Static Assets). Uso: node scripts/embed-assets.mjs
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, relative, extname } from 'node:path';

const ROOT = 'dist/client';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp' };
const files = {};
const walk = (dir) => {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (!f.startsWith('.')) files['/' + relative(ROOT, p).split('\\').join('/')] = { type: TYPES[extname(f)] ?? 'application/octet-stream', b64: readFileSync(p).toString('base64') };
  }
};
walk(ROOT);
mkdirSync('.wrangler/embedded', { recursive: true });
writeFileSync('.wrangler/embedded/assets.js', `export default ${JSON.stringify(files)};\n`);
console.log(`Embebidos ${Object.keys(files).length} archivos`);
