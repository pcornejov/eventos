#!/usr/bin/env bash
# Lighthouse móvil sobre una invitación del seed. Uso: lighthouse.sh [BASE_URL] [MIN_SCORE]
set -euo pipefail
BASE=${1:-http://127.0.0.1:8788}
MIN=${2:-85}
CHROME=${CHROME_PATH:-$(ls -d /opt/pw-browsers/chromium-*/chrome-linux*/chrome 2>/dev/null | head -1)}
OUT=$(mktemp -d)/lh.json
CHROME_PATH="$CHROME" npx -y lighthouse@12 "$BASE/i/camila-y-diego?g=demo-familia-gonzalez" \
  --chrome-flags="--headless=new --no-sandbox" --form-factor=mobile \
  --only-categories=performance,accessibility,best-practices --output=json --output-path="$OUT" --quiet
node -e "
const r=require('$OUT');let ok=true;
for(const [k,v] of Object.entries(r.categories)){const s=Math.round(v.score*100);console.log(k.padEnd(16),s);if(k==='performance'&&s<$MIN)ok=false}
for(const a of ['first-contentful-paint','largest-contentful-paint','total-blocking-time','cumulative-layout-shift'])console.log(a.padEnd(26),r.audits[a].displayValue);
if(!ok){console.error('Performance bajo $MIN');process.exit(1)}"
