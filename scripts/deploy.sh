#!/usr/bin/env bash
# Deploy completo a Cloudflare: recursos (D1/R2) → build → migraciones → seed → deploy → smoke test.
# Requiere CLOUDFLARE_API_TOKEN (y CLOUDFLARE_ACCOUNT_ID si el token ve varias cuentas).
set -euo pipefail
DB_NAME=eventos-pro
BUCKET=eventos-pro-media
W="npx wrangler"

echo "▶ Verificando D1 ($DB_NAME)…"
DB_ID=$($W d1 list --json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{const l=JSON.parse(s);const d=l.find(x=>x.name==='$DB_NAME');process.stdout.write(d?d.uuid:'')}catch{}})")
if [ -z "$DB_ID" ]; then
  echo "  creando D1…"
  $W d1 create "$DB_NAME" >/dev/null
  DB_ID=$($W d1 list --json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const l=JSON.parse(s);process.stdout.write(l.find(x=>x.name==='$DB_NAME').uuid)})")
fi
# Escribe el database_id real en wrangler.jsonc (reemplaza el placeholder).
node -e "const fs=require('fs');const p='wrangler.jsonc';fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace(/\"database_id\": \"[^\"]*\"/,'\"database_id\": \"$DB_ID\"'))"
echo "  database_id = $DB_ID"

echo "▶ Verificando R2 ($BUCKET)…"
$W r2 bucket list 2>/dev/null | grep -q "$BUCKET" || $W r2 bucket create "$BUCKET"

echo "▶ Build"
npm run build

echo "▶ Migraciones remotas"
$W d1 migrations apply "$DB_NAME" --remote

echo "▶ Seed remoto (idempotente)"
npx tsx seed/build.ts
$W d1 execute "$DB_NAME" --remote --file seed/seed.generated.sql

echo "▶ Secret del PaymentProvider mock"
if ! $W secret list 2>/dev/null | grep -q MOCK_PAYMENT_SECRET; then
  node -e "process.stdout.write(require('crypto').randomBytes(24).toString('hex'))" | $W secret put MOCK_PAYMENT_SECRET
fi

echo "▶ Deploy"
OUT=$($W deploy --var APP_ENV:production 2>&1 | tee /dev/stderr)
URL=$(echo "$OUT" | grep -oE 'https://[a-zA-Z0-9.-]+\.workers\.dev' | head -1)
echo "▶ Smoke test en ${URL:-<sin URL>}"
[ -n "$URL" ] && bash scripts/smoke.sh "$URL"
