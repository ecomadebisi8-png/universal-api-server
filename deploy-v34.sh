#!/usr/bin/env bash
# Deploy v3.4 — isolated so the deploy command is never replayed from history.
set -e
cd "$(dirname "$0")"

echo "== preflight =="
npx tsc --noEmit && echo "tsc clean"

echo "== dry-run =="
npx wrangler deploy --dry-run >/dev/null 2>&1 && echo "dry-run ok"

echo "== deploy =="
npx wrangler deploy 2>&1 | tail -6

echo "== live version check =="
sleep 3
curl -s https://universal-api-server-v3.ecomadebisi8-94e.workers.dev/ | head -c 160
echo