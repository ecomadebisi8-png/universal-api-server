/* ============================================================
   Universal API Server v3.7 — live test suite
   Webhooks: subscriptions, HMAC signing, outbox + retries.
   The cron fires every minute → polls here wait up to ~2 minutes.
   Run: node tests/test-v3.7.mjs
   ============================================================ */

import crypto from 'node:crypto'

const BASE = 'https://universal-api-server-v3.ecomadebisi8-94e.workers.dev'
const RUN = 't37' + Date.now().toString(36)

let passed = 0, failed = 0
const failures = []
function ok(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✅ ${name}`) }
  else { failed++; failures.push(name); console.log(`  ❌ ${name}${detail ? ' — ' + detail : ''}`) }
}
async function req(method, path, { token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers['Authorization'] = `Bearer ${token}`
  const r = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined })
  let data = null
  try { data = await r.json() } catch { /* non-JSON */ }
  return { status: r.status, data }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function pollFor(fn, ms = 200_000) { // Cloudflare crons are best-effort: be patient
  const start = Date.now()
  while (Date.now() - start < ms) {
    const v = await fn()
    if (v) return v
    await sleep(4000)
  }
  return null
}
/** Recompute the X-UAS-Signature over the exact stored body. */
function verifySignature(secret, header, body) {
  const m = String(header).match(/t=(\d+),v1=([0-9a-f]+)/)
  if (!m) return false
  const digest = crypto.createHmac('sha256', secret).update(`${m[1]}.${body}`).digest('hex')
  return crypto.timingSafeEqual(Buffer.from(digest), Buffer.from(m[2]))
}

async function main() {
  console.log(`\n=== Universal API Server v3.7 — live tests against ${BASE} ===\n`)

  /* -- 1. health + version -- */
  console.log('— health & version')
  let r = await req('GET', '/')
  ok('health 200', r.status === 200)
  ok('version is 3.7.0', r.data?.version === '3.7.0', `got ${r.data?.version}`)

  /* -- 2. session -- */
  const email = `${RUN}@example.com`
  const password = 'TestPass-v37!'
  r = await req('POST', '/api/v1/auth/register', { body: { email, password } })
  const token = r.data?.access_token
  ok('register 201 + token', r.status === 201 && !!token)

  /* -- 3. catalog + validation -- */
  console.log('— subscriptions')
  r = await req('GET', '/api/v1/webhooks/events', { token })
  ok('event catalog 200 (item.created present)', r.status === 200 && (r.data?.event_types ?? []).includes('item.created'))
  r = await req('GET', '/api/v1/webhooks/events')
  ok('event catalog is public (harmless info, like /ai/models)', r.status === 200)
  r = await req('GET', '/api/v1/webhooks')
  ok('webhook list without JWT → 401', r.status === 401)

  r = await req('POST', '/api/v1/webhooks', { token, body: { url: 'http://insecure.example.com/hook', events: ['item.created'] } })
  ok('plain http url rejected 400', r.status === 400, `got ${r.status}`)
  r = await req('POST', '/api/v1/webhooks', { token, body: { url: 'https://example.com/hook', events: [] } })
  ok('empty events rejected 400', r.status === 400)
  r = await req('POST', '/api/v1/webhooks', { token, body: { url: 'https://example.com/hook', events: ['not.a.real.event'] } })
  ok('unknown event rejected 400 + catalog offered', r.status === 400 && Array.isArray(r.data?.available))
  r = await req('POST', '/api/v1/webhooks', { body: { url: 'https://example.com/hook', events: ['item.created'] } })
  ok('no JWT → 401', r.status === 401)

  // Point at our own worker root: the POST lands (worker answers 404 JSON),
  // which proves the delivery actually goes out over the internet.
  const hookUrl = `${BASE}/`
  r = await req('POST', '/api/v1/webhooks', { token, body: { url: hookUrl, events: ['item.created', 'api_key.created'], description: 'v3.7 outbox test' } })
  ok('register webhook 201', r.status === 201, `got ${r.status}`)
  const webhook = r.data?.webhook
  const secret = webhook?.secret
  ok('secret returned once (whsec_…)', typeof secret === 'string' && secret.startsWith('whsec_'))
  ok('warning says save the secret', !!r.data?.warning)
  ok('verify hint present', !!r.data?.verify_hint)

  r = await req('GET', '/api/v1/webhooks', { token })
  const listed = (r.data?.webhooks ?? []).find((w) => w.id === webhook.id)
  ok('list masks the secret', !!listed && !listed.secret.includes(secret.slice(6)), listed?.secret)
  ok('list keeps events', listed?.events?.includes('item.created') === true)

  r = await req('POST', `/api/v1/webhooks/${webhook.id}/test`, { token })
  ok('test POST reaches the endpoint', r.status === 200 || r.status === 502, `got ${r.status}`)
  ok('test reports http_status', r.data?.http_status !== undefined, JSON.stringify(r.data))
  console.log(`  ℹ️  test endpoint result: ${r.status} http=${r.data?.http_status} err=${r.data?.error ?? 'none'}`)

  /* -- 4. ownership isolation -- */
  const otherEmail = `${RUN}b@example.com`
  r = await req('POST', '/api/v1/auth/register', { body: { email: otherEmail, password } })
  const tokenB = r.data?.access_token
  r = await req('GET', `/api/v1/webhooks/${webhook.id}`, { token: tokenB })
  ok('another user cannot see the webhook → 404', r.status === 404)
  r = await req('PATCH', `/api/v1/webhooks/${webhook.id}`, { token: tokenB, body: { active: false } })
  ok('another user cannot modify → 404', r.status === 404)

  /* -- 5. real event → outbox delivery (cron waits up to ~2 min) -- */
  console.log('— outbox (cron scans every minute)')
  r = await req('POST', '/api/v1/db/items', { token, body: { name: `wh-test-${RUN}` } })
  ok('item.created event fired (201)', r.status === 201)

  // Wait for a delivery that has actually been ATTEMPTED (attempts >= 1): the
  // scan tick enqueues it, and the POST goes out on the same or next tick
  // (D1 read-after-write lag can hide a just-inserted row from the same tick).
  const delivery = await pollFor(async () => {
    const x = await req('GET', `/api/v1/webhooks/${webhook.id}/deliveries`, { token })
    const rows = x.data?.deliveries ?? []
    return rows.find((d) => d.event_type === 'item.created' && d.attempts >= 1) ?? null
  })
  ok('delivery row enqueued + attempted from the live event bus', !!delivery)
  if (delivery) {
    ok('delivery body is JSON with payload', (() => {
      try { return JSON.parse(delivery.body).type === 'item.created' } catch { return false }
    })())
    ok('HMAC signature header stored on the delivery', /t=\d+,v1=[0-9a-f]{64}/.test(delivery.signature))
    ok('signature verifies against the secret (recomputed locally)', verifySignature(secret, delivery.signature, delivery.body))
    ok('cron attempted delivery (attempts ≥ 1)', delivery.attempts >= 1, `attempts=${delivery.attempts}`)
    console.log(`  ℹ️  delivery status=${delivery.status} attempts=${delivery.attempts} code=${delivery.response_code ?? '—'} err=${delivery.last_error ?? '—'}`)
  }

  /* -- 6. PATCH / DELETE -- */
  console.log('— update + delete')
  r = await req('PATCH', `/api/v1/webhooks/${webhook.id}`, { token, body: { description: 'renamed', active: false } })
  ok('PATCH 200', r.status === 200 && r.data?.webhook?.active === 0)
  r = await req('PATCH', `/api/v1/webhooks/${webhook.id}`, { token, body: {} })
  ok('empty PATCH rejected 400', r.status === 400)
  r = await req('GET', `/api/v1/webhooks/${webhook.id}`, { token })
  ok('renamed description sticks', r.data?.webhook?.description === 'renamed')

  r = await req('DELETE', `/api/v1/webhooks/${webhook.id}`, { token })
  ok('DELETE 200', r.status === 200)
  r = await req('GET', `/api/v1/webhooks/${webhook.id}`, { token })
  ok('gone after delete → 404', r.status === 404)
  r = await req('DELETE', `/api/v1/webhooks/${webhook.id}`, { token })
  ok('delete again → 404', r.status === 404)

  /* -- 7. regression: public routes still public (v3.4 catch-all lesson) -- */
  console.log('— mount-order regressions')
  r = await req('GET', '/api/v1/ai/models')
  ok('public AI catalog still public → 200', r.status === 200)
  r = await req('GET', '/api/v1/ai')
  ok('AI module map still public → 200', r.status === 200)

  /* -- summary -- */
  console.log(`\n=== RESULTS: ${passed} passed, ${failed} failed ===`)
  if (failures.length) {
    console.log('Failed tests:')
    for (const f of failures) console.log('  - ' + f)
  }
  process.exit(failed ? 1 : 0)
}

main().catch((e) => {
  console.error('SUITE CRASHED:', e)
  process.exit(1)
})