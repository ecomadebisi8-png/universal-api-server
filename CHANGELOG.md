# Changelog — Universal API Server

All notable changes live here, newest first. Each released version is also pushed
to its own GitHub repository named by version (`universal-api-server-v3`, `…-v3.1`, …).

---

## [3.4.0] — 2026-11-30

Milestone "the server gets a brain" — Cloudflare Workers AI gateway with per-key quotas, owner-class default API keys (minted at signup, reloaded at every login), and an OpenAI-compatible endpoint. **21/21 live tests passing.**

### AI gateway (`src/lib/ai.ts`, `src/routes/ai.ts`)
- **`POST /api/v1/ai/chat`** — messages in, completion out; `model`, `max_tokens`, `temperature`, `finetune`, `stream` options. Streaming passes the Workers AI SSE stream straight through.
- **`POST /api/v1/ai/embed`** — batch embeddings (1–100 texts) for search/recommendations.
- **`GET /api/v1/ai/models`** — public catalog: 3 chat + 2 embed models, our LoRA fine-tune first.
- **`GET /api/v1/ai/quota`** — per-key daily usage.
- **`POST /v1/chat/completions`** — OpenAI-compatible: any OpenAI SDK points `base_url` at us; unknown model names map to the default fine-tune.
- Default chat model is our own LoRA adapter `uas-default` (mistral-7b base); raw chat template via `raw: true`.
- AI usage emits `ai.request` / `ai.quota_exceeded` events on the v3.3 event bus.

### Default API keys (`src/lib/default-key.ts`, `src/lib/key-store.ts`)
- Every account gets **one owner-class key at signup** (`sk_live_…`), permissions `read/write/admin`, largest daily AI budget.
- **Reloaded on every login** (password + OTP): plaintext is AES-GCM encrypted at rest (HKDF from `JWT_SECRET`), decrypted per request — a DB dump alone can't expose it.
- User-created keys are `standard` class: smaller budget, and **cannot revoke the default key** (403 — rotate only). `POST /api/v1/auth/api-keys/default/rotate` re-issues.

### Quotas (`src/lib/ai-quota.ts`)
- D1 `ai_usage` table, per-key daily token budgets: owner keys get the biggest budget, standard keys a smaller one. Exceeded → 429 + `Retry-After`.
- Streaming is metered with a floor estimate so quota can't be bypassed by streaming.

### Fixes
- **Mount-order 401 on the public catalog** — the events app mounts at `/api/v1` with auth on `*`, so mounting it before `/api/v1/ai` 401'd unauthenticated requests to `/ai/models`. Specific prefixes now mount before the catch-all.
- Bad `messages` bodies (non-array) return 400 instead of 500.

### Test UI
- New `test-ui/ai.html` playground: chat (plain + streaming), embeddings, quota card, default-key load/rotate — synced to the canonical Pages URL.

### Tests
- `tests/test-v3.4.mjs` — **21/21 passing against production** (`tests/v3.4-results.txt`): default-key lifecycle, owner-class enforcement, rotate semantics, AI chat/embed/quota via both auth methods, 400/401 paths, OpenAI-compat shape, db regression.

---

## [3.3.0] — 2026-11-26

Milestone "real-time core" — **push once, appears everywhere**: append-only event bus in D1, live SSE stream, JSON poll, offline sync, plus login-500 hotfixes.

### Real-time (new module `src/routes/events.ts` + `src/lib/events.ts`)
- **Event bus** — append-only D1 `events` table (`seq` AUTOINCREMENT as the client cursor). `publishEvent` never throws (logs a warning) so it is safe to call after any mutation. Events are pruned at 14 days by the daily cron.
- **`GET /api/v1/events`** — Server-Sent Events stream: 2s D1 poll (the correctness mechanism) + in-isolate wake for instant delivery, heartbeat every 15s, `Last-Event-ID` / `?since=` resume. Cursor starts at `MAX(seq)` — only newer events.
- **`GET /api/v1/events/history?since=&limit=`** — JSON poll fallback for clients that cannot hold a stream.
- **`GET /api/v1/sync/changes?since=N`** — offline-first delta pull for mobile.
- **Event publishers** on all main mutations: `user.registered`, `user.login`, `user.password_changed`, `api_key.created`, `api_key.revoked`, `item.created`, `item.deleted`, `profile.avatar_updated`, `profile.avatar_removed`.
- **Visibility rule:** `user_id = NULL` → global event (every subscriber); otherwise only that user and API keys owned by that user.
- **API-key ownership** — the key record now carries `user_id` (`c.set('apiKey', …)`), so key-authenticated streams see their owner's events.
- **Kill switch** — `REALTIME_ENABLED` wrangler var: `"false"` returns 503 on all realtime endpoints; verified locally (see `tests/v3.3-results.txt`).

### Hotfixes
- **Login-500 fix** — rate limiter is now memory-first: D1 confirm only past 25/window (global cap still 100/min). Normal traffic does ~0–2 D1 writes/request instead of 2–5.
- **Sampled logging** — `api_logs`: 100% of 4xx/5xx and security paths, 20% of 2xx. Same audit signal, a fraction of the writes.

### Tests
- `tests/test-v3.3.mjs` — **60/60 passing against production**: health/register/login/me/change-password/keys/items/profile regression, events (history contains `api_key.created` + `item.created`, cursor advances, `since=cursor` → `[]`), SSE receives `item.created` within 4s (Bearer **and** API key), no-auth/invalid-key → 401, kill switch 503s. Results in `tests/v3.3-results.txt`.

### Notes
- Isolates share no memory: the in-isolate subscriber map is a latency optimization only — the D1 poll remains the source of truth.
- No schema migration needed for existing databases beyond the new `events` table (created automatically).

---

## [3.2.0] — 2026-11-20

Milestone "identity" — per-user profile pictures on Backblaze B2 (private bucket) + test-UI polish.

### Profile pictures
- `src/lib/b2.ts` presigns B2 URLs (aws4fetch): 5 MB max, jpg/png/webp/gif/avif.
- Routes at `/api/v1/profile`: `/me`, `/avatar/upload-url`, `/avatar` (attach), `DELETE /avatar`, `/avatar/display-url` (short-lived signed read URLs, 5 min, auto-refresh in the UI).
- Flow: browser → server for a signed URL → browser → B2 direct PUT → browser → server attach. Raw stored object URLs 403 by design (bucket is private).
- Requires worker secrets `B2_KEY_ID`, `B2_APP_KEY`, `B2_BUCKET`, `B2_ENDPOINT`, `B2_REGION`; endpoints return 503 "Storage not configured" until set.
- One-call upload (`POST /avatar/upload`) later added so bytes ride through the Worker — B2's bucket CORS only grants GET, so the presigned browser PUT path was unreliable from the Pages UI.

### Test UI
- 8 pages now (index, status, auth, api-keys, sandbox, database, admin, profile); all list displays render as record cards; favicon on every page; token bar shows the avatar (initials fallback).

---

## [3.1.0] — 2026-11-20

Milestone "hardening + admin" — security fixes, big performance win, owner-only admin panel, rich health endpoint.

### Security
- **OTP codes are now hashed at rest** (salted SHA-256 per email) instead of stored in plaintext.
- **OTP codes are never echoed in production** — the dev-only `otp_code` response field is gated behind `ENVIRONMENT !== 'production'` or an explicit `DEV_OTP_ECHO` opt-in. (Previously anyone could request a code for any email and receive it in the response — a full account-takeover vector.)
- **OTP brute-force guard** — codes die after 5 failed verify attempts.
- **Production-safe error handler** — internal error messages (SQL, stack text) no longer leak in responses; full detail stays in worker logs.
- **Input validation everywhere** — email format + min-8-char password on register, permission allow-lists (`read|write|admin`) and expiry bounds on API-key creation, non-empty ≤200-char names on items.
- **`/api/v1/db/items` now requires auth** (JWT or API key) — D1 writes were previously open to the public.
- Security headers on every response: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`.
- `.dev.vars` added to `.gitignore`; local dev secrets can no longer be committed.

### Performance
- **Table bootstrap runs once per isolate instead of on every request.** Every request previously executed ~13 `CREATE TABLE IF NOT EXISTS` + index statements against D1 before serving; now memoized per isolate with a self-healing retry on failure. Large latency and D1-billing win.

### Admin (owner-only)
- New module `src/routes/admin.ts` mounted at `/api/v1/admin`, guarded by `ADMIN_EMAILS` (currently `ecomadebisi8@gmail.com, adebisitemiloluwa8@gmail.com` — see wrangler.toml).
  - `GET /api/v1/admin/me` — admin identity.
  - `GET /api/v1/admin/stats` — users, keys, live sessions, 24h requests, items, pending OTPs, throttled IPs, version.
  - `GET /api/v1/admin/logs?limit=N` — recent request log (capped at 500).
  - `GET /api/v1/admin/users` — user list.
  - `POST /api/v1/admin/users/:id/role` — promote/demote (`admin`|`user`).
  - Non-owner tokens get **403**; no token gets **401**.

### Health
- `GET /` now returns version, environment, ISO timestamp, **pretty local date/time** (e.g. "Friday, 20 November 2026", "05:30:43 am", `Africa/Lagos`), **uptime** (e.g. `2h 14m 31s` + raw seconds), and a **D1 ping** (`db: connected|unreachable`).

### API behavior
- `DELETE /api/v1/db/items/:id` returns a real **404** when nothing was deleted.
- `POST /api/v1/auth/change-password` rejects reusing the old password (400).
- Daily cron also prunes dead OTP rows older than 1 day.
- Dead `apiKeyAuth` middleware removed; `authOrApiKey` is the single auth path.

### Ops & tooling
- `wrangler.toml`: compatibility date → 2026-01-01, observability logging enabled, `ADMIN_EMAILS` + `DISPLAY_TIMEZONE` vars.
- Version constant lives in `src/version.ts` (single source of truth).
- Test suite (`test-v3-live.js`) extended to 49 checks: validation paths, auth-gated items, admin 401/403, security headers, OTP no-leak, real 404s.

### Test results
- **49/49 passing** against production (`universal-api-server-v3.ecomadebisi8-94e.workers.dev`).
- OTP happy path + admin happy path additionally verified on a local dev server.

### Test UI (new)
- `test-ui/` folder: `index`, `status`, `auth`, `api-keys`, `sandbox`, `database`, `admin` pages + shared `assets/style.css` + `assets/app.js`.
- Dark glass theme, Chelsea-blue accents, Space Grotesk/Inter/JetBrains Mono, token session bar, live-ticking uptime, syntax-highlighted JSON console, toasts, copy/sign-out actions.
- Note: serve over http (GitHub Pages) for the session token to persist across pages; `file://` origins drop localStorage.

### Migration notes (existing D1 database)
- `ALTER TABLE otp_codes ADD COLUMN code_hash` + `attempts` — applied automatically, idempotent.
- `ALTER TABLE otp_codes DROP COLUMN code` — the legacy plaintext column is dropped (it is NOT NULL with no default and breaks inserts when rows carry only the hash).
- Existing users, refresh tokens, and API keys are untouched.

---

## [3.0.0] — 2025-11 (v3 baseline)

Modular refactor of the monolith (`index.ts` split into `lib/`, `middleware/`, `routes/`):
real API-key listing with ownership-scoped revoke, D1-backed global rate limiting,
edge-cache bypass (`no-store`), malformed-body 400s, change-password + logout-all,
API-key permission enforcement (403), daily cron housekeeping.

## [2.x] — v1/v2 lineage

Single-file Hono worker: register/login/me, JWT access+refresh rotation,
PBKDF2 password hashing, OTP endpoints, API keys, project-alpha/beta sandboxes,
D1 items CRUD, rate limiting, `test-ui.html` served via GitHub Pages.