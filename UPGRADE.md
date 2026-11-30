# UPGRADE.md — Universal API Server roadmap

Ideas are grouped by target version and marked by effort/impact.
Check off items as they ship; each shipped version gets its own GitHub
repository named by the version (v3.1 → `universal-api-server-v3.1`, …)
and a CHANGELOG.md entry.

Legend: 🟢 quick win · 🟡 medium · 🔴 project · 💰 costs money (needs card/plan)
⭐ = recommended next

---

## v3.2 — Identity — ✅ SHIPPED (2026-11-20)

Per-user B2 avatar storage, profile module, record-card UI. See CHANGELOG [3.2.0].

## v3.3 — Real-time core — ✅ SHIPPED (2026-11-26)

Event bus (D1 `events` table) + SSE stream + JSON poll + offline sync + kill
switch (`REALTIME_ENABLED`). 60/60 live tests in `tests/`. See CHANGELOG [3.3.0].

## v3.4 — AI Gateway — ✅ SHIPPED (2026-11-30)

Workers AI gateway (`/api/v1/ai/chat|embed|models|quota`), OpenAI-compatible
`POST /v1/chat/completions`, owner-class default API keys (minted at signup,
reloaded at every login, AES-GCM at rest, rotate-only), per-key D1 quotas with
429 + `Retry-After`, `test-ui/ai.html` playground. **21/21 live tests passing.**
See CHANGELOG [3.4.0]. LoRA adapter upload (`uas-default`) still pending — the
"my own trained model" step, path documented in `AI-MODELS.md`.

## v3.5 — Multi-app + email/webhooks — ⭐ NEXT

1. ⭐ **Multi-app namespacing** — app_id-scoped keys/items/events so one server
  fronts many apps. 🟡 (builds on per-user/owner-class key scoping from v3.4)
2. ⭐ **Webhook outbox** — register webhooks (user.created, ai.request…),
  deliver with retries + HMAC signing. Cloudflare Queues where free-tier
  allows, cron-driven fallback. 🔴
3. **Real OTP delivery via Brevo** — wire `send-otp` to Brevo (free tier, no
  card needed) so codes actually reach users. 🟡
4. **Password reset flow** — `/auth/forgot` + `/auth/reset` on top of OTP
  delivery. 🟢
5. **"My own model"** — train on Hugging Face (AutoTrain) and upload the
  `uas-default` LoRA adapter via `wrangler ai finetune` (free during beta,
  <300 MB, rank ≤ 8/32, supported bases only). Full path in `AI-MODELS.md`. 🟡

## v3.6 — API surface & DX (old v3.3 list)

1. ⭐ **OpenAPI 3.1 spec + Swagger UI** — document every endpoint, generate from
  route definitions, serve `/docs` on the worker. 🟡 huge DX win.

2. **Request/response validation with Zod** — replace hand-rolled checks with
  schemas; automatic 400s with field-level errors. 🟡

3. **Cursor pagination** — items and logs endpoints (offset pagination dies on
  D1 at scale). 🟢

4. **Filtering & sorting** — `/db/items?sort=created_at&order=desc`,
  `/admin/logs?status=429&path=…`. 🟢

5. **Rate-limit headers** — `X-RateLimit-Limit/Remaining/Reset` + `Retry-After`
  on 429s (retry_after already exists in the body). 🟢

6. **Per-route rate limits** — stricter limits on auth endpoints (10/min),
  looser on health (300/min). 🟢

7. **Idempotency keys** — `Idempotency-Key` header on POST endpoints, stored in
  D1 for 24h, replay the original response. 🟡

8. **Bulk operations** — `POST /db/items/batch` (≤100 creates in one call). 🟢

## v3.6 backlog — Data & multi-tenancy (from old v3.4)

9. ⭐ **Per-user items** — tag items with `user_id`, scope reads/writes to the
  owner; `GET /db/items?mine=true` for admins to see all. 🟡

10. **Soft delete** — `deleted_at` column + tombstone queries for items and users. 🟢

11. **User profile endpoints** — `GET/PATCH /auth/profile` (display name, avatar,
  metadata JSON). 🟢

12. **Audit trail** — who-changed-what table for admin actions (role changes,
  revocations). 🟡

13. **Analytics rollups** — daily counters table fed by the cron; admin dashboard
  charts from `/admin/stats?range=7d`. 🟡

14. **Data export** — `GET /admin/export?type=users|items|logs` → CSV/JSON in D1. 🟢

## v3.6 backlog — Admin superpowers (from old v3.5)

15. ⭐ **Admin dashboard HTML** — dedicated `admin.html` on GitHub Pages (or a
  `ADMIN_UI=on` route on the worker) rendering stats/logs/users live. 🟡

16. **Maintenance mode** — `ADMIN_MAINTENANCE=true` var → all writes 503 with
  a friendly body; admin endpoints stay up. 🟢

17. **Announcements/banners** — admin sets a message served at `/banner`,
  rendered by the test UI. 🟢

18. **Impersonation** — admin mints a short-lived read-only token for a user to
  debug their issues; hard-logged, self-expiring. 🟡

19. **Webhook outbox** — register webhooks (user.created, key.revoked), deliver
  with retries + signing secret. 🔴

20. **Feature flags** — per-user/per-key boolean flags from D1, checked in
  middleware. 🟡

## v4.0 — Platform thinking

21. **Multi-tenant workspaces** — orgs, members, invitations, roles
  (owner/admin/member/guest). 🔴 big schema change.

22. **OAuth2 provider** — turn the server into an identity provider:
  `/oauth/authorize`, `/oauth/token`, PKCE, client registration. 🔴

23. **Realtime** — Durable Object rooms for chat/notifications; WebSocket hub
  behind `/ws`. 🔴 (natural fit for a future messaging product.)

24. **Background jobs** — Cloudflare Queues for email sends, webhook delivery,
  exports; cron → queue → consumer split. 🟡

25. **Caching layer** — KV or Cache API for hot reads (items lists, stats),
  purged on writes. 🟡

26. **Custom domain + TLS** — put the API on a real domain (`api.yourdomain.dev`)
  instead of `*.workers.dev`. 💰 domain registration.

27. **Cloudflare Zero Trust in front** — email/OTP login gate on the worker URL
  for owner-only infra. 💰 needs a card; revisit if payments become possible.

28. **Multi-region D1 read replicas + location hints** — only worth it at scale.

---

## Cross-cutting chores (any version)

- 🟢 `CI: typecheck + test suite on push` (GitHub Actions, free for public repos).
- 🟢 `npm audit` + Dependabot.
- 🟡 Unit tests (Vitest + @cloudflare/vitest-pool-workers) — the live suite
  covers e2e; unit tests would cover pure logic (jwt, password, keyAllowsMethod).
- 🟡 Structured JSON logging (replace hono/logger) for log searchability.
- 🟡 Error tracking — Sentry or Cloudflare's Logpush to R2.
- 🟢 `GET /version` + `GET /healthz` aliases for monitoring tools.
- 🟡 Staging environment — `[env.staging]` in wrangler.toml, deploy previews
  before production.
- 🟢 `README.md` rewrite — architecture diagram, quickstart, scripts, links.

---

## Repo naming convention for releases

| Version | Repository | What it holds |
|---------|------------|---------------|
| v3 (baseline) | `universal-api-server-v3` | full source at 3.0.0 + newer |
| v3.1 | `universal-api-server-v3.1` | this release, tagged snapshot |
| v3.2 | `universal-api-server-v3.2` | identity milestone snapshot |
| v3.3 | `universal-api-server-v3.3` | real-time core snapshot |
| v3.4 | `universal-api-server-v3.4` | AI gateway snapshot (private) |
| … | … | … |

Rule: the local project folder is always the newest code; when a version ships,
push a tagged snapshot to that version's repo and add the CHANGELOG entry.