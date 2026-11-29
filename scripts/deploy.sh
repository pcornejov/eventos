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
NO_R2=0
if $W r2 bucket list >/dev/null 2>&1; then
  $W r2 bucket list | grep -q "$BUCKET" || $W r2 bucket create "$BUCKET"
  CONFIG=./wrangler.jsonc
else
  # R2 no habilitado en la cuenta: se despliega sin binding MEDIA (sin subida de fotos).
  echo "  ⚠ R2 no está habilitado en la cuenta: deploy sin subida de imágenes."
  NO_R2=1
  CONFIG=./wrangler.deploy-nor2.jsonc
  node -e "const fs=require('fs');fs.writeFileSync('$CONFIG',fs.readFileSync('wrangler.jsonc','utf8').replace(/\\s*\"r2_buckets\":\\s*\\[[^\\]]*\\],?/,''))"
fi

echo "▶ Build"
WRANGLER_CONFIG=$CONFIG npm run build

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
# DEPLOY_MODE=assets (por defecto) usa Workers Static Assets. Si la subida de
# assets falla (p. ej. un proxy que reescribe Authorization), o con
# DEPLOY_MODE=standalone, se embeben los archivos de la SPA en el bundle.
MODE=${DEPLOY_MODE:-assets}
LOG=$(mktemp)
if [ "$MODE" = "assets" ]; then
  $W deploy --var APP_ENV:production 2>&1 | tee "$LOG" || true
  if grep -q "Asset upload failed\|assets/upload" "$LOG"; then
    echo "  ⚠ Falló la subida de assets: reintento en modo standalone."
    MODE=standalone
  fi
fi
if [ "$MODE" = "standalone" ]; then
  node scripts/embed-assets.mjs
  NO_R2=$NO_R2 node scripts/standalone-config.mjs
  $W deploy -c wrangler.standalone.jsonc --var APP_ENV:production 2>&1 | tee "$LOG" || true
fi
if grep -q "limit of 5 cron triggers" "$LOG"; then
  echo "  ⚠ La cuenta alcanzó el límite de cron triggers del plan Free: el cron diario no quedó activo."
fi
URL=$(grep -oE 'https://[a-zA-Z0-9.-]+\.workers\.dev' "$LOG" | head -1)
[ -n "$URL" ] || { echo "✘ No se obtuvo la URL del deploy"; exit 1; }
echo "▶ Smoke test en $URL"
bash scripts/smoke.sh "$URL"
