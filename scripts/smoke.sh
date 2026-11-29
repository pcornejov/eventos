#!/usr/bin/env bash
# Smoke test post-deploy: /api/health y una invitación del seed con meta OG.
set -euo pipefail
BASE=${1:?Uso: smoke.sh https://tu-worker.workers.dev}
fail() { echo "✘ $1"; exit 1; }
health=$(curl -fsS "$BASE/api/health") || fail "/api/health no responde"
echo "$health" | grep -q '"ok":true' || fail "/api/health sin ok:true → $health"
echo "✓ /api/health"
html=$(curl -fsS "$BASE/i/camila-y-diego") || fail "/i/camila-y-diego no responde"
echo "$html" | grep -q 'property="og:title" content="Camila &amp; Diego"' || fail "og:title incorrecto"
echo "$html" | grep -q '<div id="root">' || fail "la SPA no se sirvió"
echo "✓ /i/camila-y-diego con og:title"
code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/app/events")
[ "$code" = "401" ] || fail "/api/app/events debería responder 401 sin sesión (fue $code)"
echo "✓ API protegida (401 sin sesión)"
echo "Smoke test OK"
