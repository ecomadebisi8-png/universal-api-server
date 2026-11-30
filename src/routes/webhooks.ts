/* ============================================================
   Webhooks routes (v3.7) — JWT-only subscriptions
   ─────────────────────────────────────────────────────────────
   POST   /api/v1/webhooks            register {url, events[], description?} → secret ONCE
   GET    /api/v1/webhooks            list mine (secret masked)
   GET    /api/v1/webhooks/events     subscribable event catalog
   GET    /api/v1/webhooks/:id        detail + last deliveries
   PATCH  /api/v1/webhooks/:id        update url / events / active
   DELETE /api/v1/webhooks/:id        delete (pending deliveries cancelled)
   POST   /api/v1/webhooks/:id/test   synchronous signed test POST → delivery result
   GET    /api/v1/webhooks/:id/deliveries   outbox history (retries, dead letters)
   Kill switch: WEBHOOKS_ENABLED=false → 503.
   Auth scoped per sub-path (NOT module-wide *): this module sits
   under /api/v1 next to the events catch-all's siblings, and the
   catch-all rule from v3.4 applies.
   ============================================================ */

import { Hono } from 'hono'
import type { Bindings, Variables } from '../types'
import { jwtAuth } from '../middleware/auth'
import { parseJson } from '../lib/request'
import { generateApiKeyPlain } from '../lib/random'
import {
  createWebhookRow,
  deleteWebhookRow,
  getWebhookRow,
  listDeliveryRows,
  listWebhookRows,
  updateWebhookRow,
} from '../lib/db'
import { EVENT_TYPES } from '../lib/events'
import { sendTestWebhook } from '../lib/webhooks'
import { publishEvent } from '../lib/events'

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>()

app.use('/', jwtAuth)
app.use('/*', jwtAuth)

function disabled(c: any): boolean {
  return c.env.WEBHOOKS_ENABLED === 'false'
}

function maskSecret(secret: string): string {
  if (!secret || secret.length < 8) return '••••'
  return secret.slice(0, 6) + '••••' + secret.slice(-4)
}

/** Only https URLs in production — a webhook over plain http leaks the payload. */
function validateUrl(url: unknown): string | null {
  if (typeof url !== 'string' || url.length < 8 || url.length > 500) return null
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:') return null
    return u.toString()
  } catch {
    return null
  }
}

app.post('/', async (c) => {
  if (disabled(c)) return c.json({ error: 'Webhooks disabled', enabled: false }, 503)
  const user = c.get('user')
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const body = await parseJson<{ url?: string; events?: string[]; description?: string }>(c)
  const url = validateUrl(body?.url)
  if (!url) {
    return c.json({ error: 'url must be a valid https:// URL' }, 400)
  }
  const events = body?.events
  if (!Array.isArray(events) || events.length === 0 || events.some((e) => typeof e !== 'string')) {
    return c.json({ error: 'events must be a non-empty array of event type strings', available: EVENT_TYPES }, 400)
  }
  const unknown = events.filter((e) => !(EVENT_TYPES as readonly string[]).includes(e))
  if (unknown.length) {
    return c.json({ error: `unknown event types: ${unknown.join(', ')}`, available: EVENT_TYPES }, 400)
  }
  const description = typeof body?.description === 'string' ? body.description.slice(0, 200) : ''

  // No async random needed — sync hex generation, then make it URL-safe for headers.
  const secret = 'whsec_' + generateApiKeyPlain().slice(4)
  const row = await createWebhookRow(c.env.DB, user.sub, url, secret, [...new Set(events)], description)
  await publishEvent(c.env.DB, user.sub, 'webhook.created', { webhook_id: row.id, events }, 'user')
  return c.json({
    status: 'created',
    webhook: { ...row, secret }, // secret shown ONCE
    signature_header: 'X-UAS-Signature',
    verify_hint: 'HMAC-SHA256 of "<timestamp>.<raw body>" with the secret; header format t=<unix>,v1=<hex>',
    warning: 'Save the secret now. It cannot be recovered — rotate by deleting and re-registering.',
  }, 201)
})

app.get('/', async (c) => {
  if (disabled(c)) return c.json({ error: 'Webhooks disabled', enabled: false }, 503)
  const user = c.get('user')
  if (!user) return c.json({ error: 'Unauthorized' }, 401)
  const rows = await listWebhookRows(c.env.DB, user.sub)
  const safe = rows.map((w) => ({ ...w, secret: maskSecret(w.secret) }))
  return c.json({ status: 'ok', webhooks: safe, count: safe.length })
})

app.get('/events', (c) =>
  c.json({
    status: 'ok',
    event_types: EVENT_TYPES,
    notes: 'Subscribe with {"events": ["item.created", "ai.message.created"]}. Payload shape: {id, type, created_at, data:{...}}',
  })
)

app.get('/:id', async (c) => {
  if (disabled(c)) return c.json({ error: 'Webhooks disabled', enabled: false }, 503)
  const user = c.get('user')
  if (!user) return c.json({ error: 'Unauthorized' }, 401)
  const row = await getWebhookRow(c.env.DB, c.req.param('id'), user.sub)
  if (!row) return c.json({ error: 'Webhook not found' }, 404)
  const deliveries = await listDeliveryRows(c.env.DB, row.id, 5)
  return c.json({
    status: 'ok',
    webhook: { ...row, secret: maskSecret(row.secret) },
    recent_deliveries: deliveries.map((d) => ({ id: d.id, type: d.event_type, status: d.status, attempts: d.attempts, response_code: d.response_code, last_error: d.last_error, created_at: d.created_at })),
  })
})

app.get('/:id/deliveries', async (c) => {
  if (disabled(c)) return c.json({ error: 'Webhooks disabled', enabled: false }, 503)
  const user = c.get('user')
  if (!user) return c.json({ error: 'Unauthorized' }, 401)
  const row = await getWebhookRow(c.env.DB, c.req.param('id'), user.sub)
  if (!row) return c.json({ error: 'Webhook not found' }, 404)
  const limit = Math.min(Math.max(Number(c.req.query('limit') ?? '50') || 50, 1), 200)
  const deliveries = await listDeliveryRows(c.env.DB, row.id, limit)
  return c.json({ status: 'ok', deliveries, count: deliveries.length })
})

app.patch('/:id', async (c) => {
  if (disabled(c)) return c.json({ error: 'Webhooks disabled', enabled: false }, 503)
  const user = c.get('user')
  if (!user) return c.json({ error: 'Unauthorized' }, 401)
  const existing = await getWebhookRow(c.env.DB, c.req.param('id'), user.sub)
  if (!existing) return c.json({ error: 'Webhook not found' }, 404)

  const body = await parseJson<{ url?: string; events?: string[]; active?: boolean; description?: string }>(c)
  const patch: { url?: string; events?: string[]; active?: boolean; description?: string } = {}
  if (body?.url !== undefined) {
    const url = validateUrl(body.url)
    if (!url) return c.json({ error: 'url must be a valid https:// URL' }, 400)
    patch.url = url
  }
  if (body?.events !== undefined) {
    if (!Array.isArray(body.events) || body.events.length === 0) {
      return c.json({ error: 'events must be a non-empty array', available: EVENT_TYPES }, 400)
    }
    const unknown = body.events.filter((e) => !(EVENT_TYPES as readonly string[]).includes(e))
    if (unknown.length) return c.json({ error: `unknown event types: ${unknown.join(', ')}` }, 400)
    patch.events = [...new Set(body.events)]
  }
  if (body?.active !== undefined) patch.active = !!body.active
  if (body?.description !== undefined) patch.description = String(body.description).slice(0, 200)

  if (Object.keys(patch).length === 0) return c.json({ error: 'nothing to update' }, 400)
  await updateWebhookRow(c.env.DB, existing.id, user.sub, patch)
  const fresh = await getWebhookRow(c.env.DB, existing.id, user.sub)
  return c.json({ status: 'updated', webhook: fresh ? { ...fresh, secret: maskSecret(fresh.secret) } : null })
})

app.delete('/:id', async (c) => {
  if (disabled(c)) return c.json({ error: 'Webhooks disabled', enabled: false }, 503)
  const user = c.get('user')
  if (!user) return c.json({ error: 'Unauthorized' }, 401)
  const ok = await deleteWebhookRow(c.env.DB, c.req.param('id'), user.sub)
  if (!ok) return c.json({ error: 'Webhook not found' }, 404)
  await publishEvent(c.env.DB, user.sub, 'webhook.deleted', { webhook_id: c.req.param('id') }, 'user')
  return c.json({ status: 'deleted', id: c.req.param('id'), note: 'Pending deliveries were cancelled; delivered history is kept.' })
})

app.post('/:id/test', async (c) => {
  if (disabled(c)) return c.json({ error: 'Webhooks disabled', enabled: false }, 503)
  const user = c.get('user')
  if (!user) return c.json({ error: 'Unauthorized' }, 401)
  const row = await getWebhookRow(c.env.DB, c.req.param('id'), user.sub)
  if (!row) return c.json({ error: 'Webhook not found' }, 404)
  const result = await sendTestWebhook(row.url, row.secret)
  return c.json({
    status: result.ok ? 'ok' : 'failed',
    url: row.url,
    http_status: result.status,
    error: result.error,
    note: 'The test POST is signed with your webhook secret — verify the signature, then subscribe to real events.',
  }, result.ok ? 200 : 502)
})

export default app