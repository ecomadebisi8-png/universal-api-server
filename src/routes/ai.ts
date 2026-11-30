/* ============================================================
   AI routes (v3.4) — chat / embeddings / models / quota
   ─────────────────────────────────────────────────────────────
   POST /api/v1/ai/chat        messages in, streamed tokens out
   POST /api/v1/ai/embed       embeddings
   GET  /api/v1/ai/models      catalog (+ our LoRA fine-tune)
   GET  /api/v1/ai/quota       per-key daily usage + remaining
   POST /v1/chat/completions   OpenAI-compatible wrapper

   All endpoints: JWT or API key (authOrApiKey). The default
   "owner" key carries the biggest daily budget; user-created
   "standard" keys a smaller one (see src/lib/ai-quota.ts).
   AI usage emits events on the v3.3 event bus.
   ============================================================ */

import { Hono } from 'hono'
import type { Bindings, Variables } from '../types'
import { authOrApiKey } from '../middleware/auth'
import { parseJson } from '../lib/request'
import {
  AI_MODELS,
  DEFAULT_CHAT_MODEL,
  DEFAULT_EMBED_MODEL,
  DEFAULT_FINETUNE,
  extractText,
  extractUsage,
  runChat,
  runEmbed,
  type ChatMessage,
} from '../lib/ai'
import { checkQuota, ensureAiUsageTable, getDailyUsage, recordUsage } from '../lib/ai-quota'
import { publishEvent } from '../lib/events'

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>()

/* / and /models are public (catalog leaks nothing — better DX: OpenAI SDKs
   list models before authenticating). Chat/embed/quota need identity. */
app.use('/chat', authOrApiKey)
app.use('/embed', authOrApiKey)
app.use('/quota', authOrApiKey)

/** Who is calling: (userId, apiKeyId, keyClass, source). */
function caller(c: any): { userId: string | null; keyId: string; keyClass: 'owner' | 'standard'; via: 'jwt' | 'api_key' } {
  const user = c.get('user')
  const key = c.get('apiKey')
  return {
    userId: user?.sub ?? key?.user_id ?? null,
    keyId: key?.id ?? `jwt:${user?.sub ?? 'anon'}`,
    keyClass: key?.key_class === 'owner' ? 'owner' : 'standard',
    via: key ? 'api_key' : 'jwt',
  }
}

function aiMissing(c: any) {
  return c.json({ error: 'AI not configured', message: 'The Workers AI binding is missing from this deployment.' }, 503)
}

/* -- Module map -- */
app.get('/', (c) =>
  c.json({
    module: 'ai',
    version: 'v3.4',
    status: 'ok',
    finetune: DEFAULT_FINETUNE,
    default_chat_model: DEFAULT_CHAT_MODEL,
    default_embed_model: DEFAULT_EMBED_MODEL,
    endpoints: [
      'POST /api/v1/ai/chat   { messages, model?, max_tokens?, temperature?, stream?, finetune? }',
      'POST /api/v1/ai/embed  { texts: string[], model? }',
      'GET  /api/v1/ai/models',
      'GET  /api/v1/ai/quota',
      'POST /v1/chat/completions  (OpenAI-compatible)',
    ],
    quota: 'per-key daily token budget; 429 + Retry-After when exceeded',
  })
)

/* -- Catalog -- */
app.get('/models', (c) =>
  c.json({
    status: 'ok',
    models: AI_MODELS,
    finetune: { name: DEFAULT_FINETUNE, base: DEFAULT_CHAT_MODEL },
    note: 'The first entry is the server\'s own trained LoRA adapter.',
  })
)

/* -- Quota status for the calling key -- */
app.get('/quota', async (c) => {
  const who = caller(c)
  await ensureAiUsageTable(c.env.DB)
  const today = await getDailyUsage(c.env.DB, who.keyId)
  return c.json({
    status: 'ok',
    key_id: who.keyId,
    key_class: who.keyClass,
    today: { used_tokens: today.used, requests: today.requests },
  })
})

/* -- Chat -- */
app.post('/chat', async (c) => {
  if (!c.env.AI) return aiMissing(c)
  const who = caller(c)
  await ensureAiUsageTable(c.env.DB)

  const verdict = await checkQuota(c.env.DB, who.keyId, who.keyClass)
  if (!verdict.ok) {
    await publishEvent(c.env.DB, who.userId, 'ai.quota_exceeded', {
      key_id: who.keyId, used: verdict.used, budget: verdict.budget,
    })
    c.header('Retry-After', String(verdict.retry_after_seconds))
    return c.json({
      error: 'Daily AI quota exceeded',
      used_tokens: verdict.used,
      budget_tokens: verdict.budget,
      resets_in_seconds: verdict.retry_after_seconds,
      key_class: who.keyClass,
    }, 429)
  }

  const body = await parseJson<{
    messages?: ChatMessage[]
    model?: string
    max_tokens?: number
    temperature?: number
    stream?: boolean
    finetune?: string
  }>(c)

  const messages = (Array.isArray(body?.messages) ? body.messages : []).filter(
    (m: any) => m && typeof m.content === 'string' && ['system', 'user', 'assistant'].includes(m.role)
  )
  if (messages.length === 0) {
    return c.json({ error: 'messages (role/content) required' }, 400)
  }

  const opts = {
    messages,
    model: body?.model,
    max_tokens: body?.max_tokens,
    temperature: body?.temperature,
    finetune: body?.finetune,
  }

  try {
    if (body?.stream) {
      const stream = await runChat(c.env.AI, { ...opts, stream: true })
      // Stream path: usage is metered best-effort AFTER the stream is consumed.
      // Cloudflare embeds usage in the final SSE frame; we meter a floor
      // estimate up front so quota can't be trivially bypassed by streaming.
      const estIn = messages.reduce((n, m) => n + Math.ceil(m.content.length / 4), 0)
      await recordUsage(c.env.DB, who.keyId, who.userId, {
        prompt_tokens: estIn,
        completion_tokens: Math.min((opts.max_tokens ?? 512), verdict.remaining),
      })
      await publishEvent(c.env.DB, who.userId, 'ai.request', { model: opts.model ?? DEFAULT_CHAT_MODEL, stream: true })
      return new Response(stream as ReadableStream, {
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-store',
          'X-Accel-Buffering': 'no',
        },
      })
    }

    const result = await runChat(c.env.AI, { ...opts, stream: false })
    const usage = extractUsage(result)
    await recordUsage(c.env.DB, who.keyId, who.userId, usage)
    await publishEvent(c.env.DB, who.userId, 'ai.request', {
      model: opts.model ?? DEFAULT_CHAT_MODEL, stream: false, usage,
    })
    return c.json({
      status: 'ok',
      model: opts.model ?? DEFAULT_CHAT_MODEL,
      finetune: DEFAULT_FINETUNE,
      response: extractText(result),
      usage,
    })
  } catch (e) {
    return c.json(
      { error: 'AI run failed', message: e instanceof Error ? e.message : String(e) },
      502
    )
  }
})

/* -- Embeddings -- */
app.post('/embed', async (c) => {
  if (!c.env.AI) return aiMissing(c)
  const who = caller(c)
  await ensureAiUsageTable(c.env.DB)

  const verdict = await checkQuota(c.env.DB, who.keyId, who.keyClass)
  if (!verdict.ok) {
    c.header('Retry-After', String(verdict.retry_after_seconds))
    return c.json({
      error: 'Daily AI quota exceeded',
      used_tokens: verdict.used,
      budget_tokens: verdict.budget,
      resets_in_seconds: verdict.retry_after_seconds,
    }, 429)
  }

  const body = await parseJson<{ texts?: string[]; model?: string }>(c)
  const texts = (body?.texts ?? []).filter((t) => typeof t === 'string' && t.length > 0)
  if (texts.length === 0 || texts.length > 100) {
    return c.json({ error: 'texts: 1-100 non-empty strings required' }, 400)
  }

  try {
    const result = await runEmbed(c.env.AI, texts, body?.model)
    const estIn = texts.reduce((n, t) => n + Math.ceil(t.length / 4), 0)
    await recordUsage(c.env.DB, who.keyId, who.userId, { prompt_tokens: estIn, completion_tokens: 0 })
    await publishEvent(c.env.DB, who.userId, 'ai.request', {
      model: body?.model ?? DEFAULT_EMBED_MODEL, kind: 'embed', count: texts.length,
    })
    return c.json({ status: 'ok', model: body?.model ?? DEFAULT_EMBED_MODEL, count: texts.length, result })
  } catch (e) {
    return c.json({ error: 'Embed run failed', message: e instanceof Error ? e.message : String(e) }, 502)
  }
})

export default app