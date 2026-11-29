#!/usr/bin/env bash
# Levanta el Worker compilado con `wrangler dev` sobre una D1 local aislada y con seed.
set -euo pipefail
PERSIST=.wrangler/e2e
PORT=${PORT:-8788}
rm -rf "$PERSIST"
npm run build >/dev/null
DEMO_PASSWORD=${DEMO_PASSWORD:-demo-pass-123} npx tsx seed/build.ts >/dev/null
npx wrangler d1 migrations apply eventos-pro --local --persist-to "$PERSIST" >/dev/null
npx wrangler d1 execute eventos-pro --local --persist-to "$PERSIST" --file seed/seed.generated.sql >/dev/null
exec npx wrangler dev --config dist/eventos_pro/wrangler.json --port "$PORT" --persist-to "$PERSIST" --ip 127.0.0.1 --show-interactive-dev-session=false
