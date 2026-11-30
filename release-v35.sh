#!/usr/bin/env bash
# Release v3.5 — commit, tag, new version repo, push snapshot, sync Pages.
# NOTE: native git does NOT understand git-bash /tmp paths — use a native
# path for the Pages clone (the v3.4 script lost its clone to C:/tmp).
set -e
cd "$(dirname "$0")"

PAGES_CLONE="C:/tmp/uas-pages35"
rm -rf "$PAGES_CLONE"

echo "=== 1/5 git add + commit ==="
git add -A
git status --short | head -25
git commit -m "v3.5: multi-app namespacing — apps module (create/list/detail/delete + app-scoped keys), app-scoped items with server-side enforcement, app-tagged events, Apps test-UI page, API Keys default-key card. 50/50 live tests." || echo "(nothing to commit)"

echo "=== 2/5 tag ==="
git tag -f v3.5.0

echo "=== 3/5 repo + push ==="
gh auth status 2>&1 | head -4 || true
gh repo view ecomadebisi8-png/universal-api-server-v3.5 >/dev/null 2>&1 \
  && echo "repo exists" \
  || gh repo create universal-api-server-v3.5 --private --source=. --remote=v35
git push -f v35 v3:main 2>&1 | tail -3
git push -f v35 v3.5.0 2>&1 | tail -2
echo "pushed: https://github.com/ecomadebisi8-png/universal-api-server-v3.5"

echo "=== 4/5 Pages sync (v3.1 canonical test-ui) ==="
git clone -q https://github.com/ecomadebisi8-png/universal-api-server-v3.1.git "$PAGES_CLONE"
cp test-ui/apps.html "$PAGES_CLONE/test-ui/apps.html"
cp test-ui/api-keys.html "$PAGES_CLONE/test-ui/api-keys.html"
cp test-ui/ai.html "$PAGES_CLONE/test-ui/ai.html"
cp test-ui/events.html "$PAGES_CLONE/test-ui/events.html"
cp test-ui/assets/app.js "$PAGES_CLONE/test-ui/assets/app.js"
cp test-ui/assets/style.css "$PAGES_CLONE/test-ui/assets/style.css" 2>/dev/null || true
cd "$PAGES_CLONE"
git add -A
git commit -m "v3.5: Apps console (multi-app namespacing) + API Keys default-key card + v3.5 chrome" || echo "(pages already current)"
git push 2>&1 | tail -2
echo "pages: https://ecomadebisi8-png.github.io/universal-api-server-v3.1/test-ui/apps.html"

echo "=== 5/5 live version check ==="
sleep 3
curl -s https://universal-api-server-v3.ecomadebisi8-94e.workers.dev/ | head -c 160
echo