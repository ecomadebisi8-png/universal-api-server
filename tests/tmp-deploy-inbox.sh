#!/usr/bin/env bash
set -e
cd /c/Users/Temiloluwa/universal-api-server-v3
echo "=== typecheck ==="
npx tsc -p tsconfig.json --noEmit && echo "tsc OK"
echo "=== deploying worker with the in-process inbox ==="
npx wrangler deploy 2>&1 | tail -4