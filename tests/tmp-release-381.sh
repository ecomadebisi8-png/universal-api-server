#!/usr/bin/env bash
set -e
cd /c/Users/Temiloluwa/universal-api-server-v3
echo "=== git commit + tag ==="
git add -A
git commit -q -m "v3.8.1: built-in webhook test inbox (verify + view real HMAC landings), inbox UI card, docs" || echo "(nothing to commit)"
git tag -f v3.8.1 >/dev/null
echo "tagged v3.8.1"
echo "=== push snapshot repo ==="
gh repo create universal-api-server-v3.8.1 --private --source=C:/Users/Temiloluwa/universal-api-server-v3 --remote=uas-v381 2>/dev/null || git remote add uas-v381 https://github.com/ecomadebisi8-png/universal-api-server-v3.8.1.git
git push -q uas-v381 v3 && git push -q uas-v381 v3.8.1 && git remote remove uas-v381 && echo "pushed to v3.8.1 repo"
echo "=== sync test-ui to Pages ==="
rm -rf C:/tmp/uas-pages381 2>/dev/null || true
gh repo clone ecomadebisi8-png/universal-api-server-v3.1 C:/tmp/uas-pages381 --depth 1 2>/dev/null || (cd C:/tmp/uas-pages381 && git pull -q)
cp test-ui/webhooks.html C:/tmp/uas-pages381/test-ui/webhooks.html
cd C:/tmp/uas-pages381 && git add -A && git commit -q -m "v3.8.1 UI: built-in test inbox card on webhooks page" && git push -q && echo "pages synced"
echo "=== deploy worker ==="
cd /c/Users/Temiloluwa/universal-api-server-v3 && npx wrangler deploy 2>&1 | tail -3
echo "=== verify live ==="
curl -s https://universal-api-server-v3.ecomadebisi8-94e.workers.dev/ | head -c 130; echo
rm -rf C:/tmp/uas-pages381 && echo "temp clone cleaned"