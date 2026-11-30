#!/usr/bin/env bash
# Release v3.4 — commit, tag, new version repo, push snapshot, sync Pages.
set -e
cd "$(dirname "$0")"

echo "=== 1/5 git add + commit ==="
git add -A
git status --short | head -25
git commit -m "v3.4: AI gateway (chat/embed/models/quota), OpenAI-compatible /v1/chat/completions, owner-class default API keys (minted at signup, reloaded at login), per-key AI quotas. Mount specific prefixes before the events catch-all so the public model catalog isn't 401'd. 21/21 live tests." || echo "(nothing to commit)"

echo "=== 2/5 tag ==="
git tag -f v3.4.0
git tag -l v3.4.0

echo "=== 3/5 gh auth ==="
gh auth status 2>&1 | head -4 || true

echo "=== 4/5 repo + push ==="
gh repo view ecomadebisi8-png/universal-api-server-v3.4 >/dev/null 2>&1 \
  && echo "repo exists" \
  || gh repo create universal-api-server-v3.4 --private --source=. --remote=v34
git push -f v34 v3:main 2>&1 | tail -3
git push -f v34 v3.4.0 2>&1 | tail -2
echo "pushed: https://github.com/ecomadebisi8-png/universal-api-server-v3.4"

echo "=== 5/5 Pages sync (v3.1 canonical test-ui) ==="
rm -rf /tmp/uas-pages && git clone -q --depth 1 https://github.com/ecomadebisi8-png/universal-api-server-v3.1.git /tmp/uas-pages
cp test-ui/ai.html /tmp/uas-pages/test-ui/ai.html
cp test-ui/assets/app.js /tmp/uas-pages/test-ui/assets/app.js
cp test-ui/assets/style.css /tmp/uas-pages/test-ui/assets/style.css 2>/dev/null || true
cd /tmp/uas-pages
git add -A
git commit -m "v3.4: add AI playground page + nav entry; sync shared assets" || echo "(pages already current)"
git push 2>&1 | tail -2
echo "pages: https://ecomadebisi8-png.github.io/universal-api-server-v3.1/test-ui/ai.html"