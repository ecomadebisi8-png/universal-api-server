#!/usr/bin/env bash
# Release v3.6 — commit, tag, new version repo, push snapshot, sync Pages.
# Native path for the Pages clone (git-bash /tmp is NOT passed to native git).
set -e
cd "$(dirname "$0")"

PAGES_CLONE="C:/tmp/uas-pages36"
rm -rf "$PAGES_CLONE"

echo "=== 1/5 git add + commit ==="
git add -A
git status --short | head -25
git commit -m "v3.6: 'the AI remembers' — persistent conversations (D1, cross-device), auto-distilled user memory injected into every chat's context, streaming chats persist, OpenAI-shape extractText fix. 49/49 live tests." || echo "(nothing to commit)"

echo "=== 2/5 tag ==="
git tag -f v3.6.0

echo "=== 3/5 repo + push ==="
gh auth status 2>&1 | head -4 || true
gh repo view ecomadebisi8-png/universal-api-server-v3.6 >/dev/null 2>&1 \
  && echo "repo exists" \
  || gh repo create universal-api-server-v3.6 --private --source=. --remote=v36
git push -f v36 v3:main 2>&1 | tail -3
git push -f v36 v3.6.0 2>&1 | tail -2
echo "pushed: https://github.com/ecomadebisi8-png/universal-api-server-v3.6"

echo "=== 4/5 Pages sync (v3.1 canonical test-ui) ==="
git clone -q https://github.com/ecomadebisi8-png/universal-api-server-v3.1.git "$PAGES_CLONE"
cp test-ui/ai.html "$PAGES_CLONE/test-ui/ai.html"
cp test-ui/api-keys.html "$PAGES_CLONE/test-ui/api-keys.html"
cp test-ui/apps.html "$PAGES_CLONE/test-ui/apps.html"
cp test-ui/events.html "$PAGES_CLONE/test-ui/events.html"
cp test-ui/assets/app.js "$PAGES_CLONE/test-ui/assets/app.js"
cp test-ui/assets/style.css "$PAGES_CLONE/test-ui/assets/style.css" 2>/dev/null || true
cd "$PAGES_CLONE"
git add -A
git commit -m "v3.6: AI remembers — chats sidebar + chat thread + memory manager on the AI page" || echo "(pages already current)"
git push 2>&1 | tail -2
echo "pages: https://ecomadebisi8-png.github.io/universal-api-server-v3.1/test-ui/ai.html"

echo "=== 5/5 live version check ==="
sleep 3
curl -s https://universal-api-server-v3.ecomadebisi8-94e.workers.dev/ | head -c 160
echo