/* ============================================================
   OpenAPI 3.1 spec — the single source for GET /openapi.json,
   GET /docs (Swagger UI), and future JS/Python SDK generation.
   Keep every path in sync with src/routes/* on each release.
   TEMPLATE-MARKERS: deleted as each module patch lands.
   ============================================================ */

/* eslint-disable @typescript-eslint/no-explicit-any */
export const openApiSpec: Record<string, any> = {
  openapi: '3.1.0',
  info: {
    title: 'Universal API Server',
    version: '3.7.0',
    description:
      'One backend for everything: accounts, JWT sessions, API keys, a D1 item store, ' +
      'cloud AI (chat/embeddings) with an OpenAI-compatible endpoint, persistent AI ' +
      'conversations and user memory, a real-time event bus (SSE + cursor sync), and ' +
      'a signed webhook outbox. Free-tier Cloudflare Workers.',
  },
  servers: [
    { url: 'https://universal-api-server-v3.ecomadebisi8-94e.workers.dev', description: 'Production (live)' },
    { url: 'http://localhost:8787', description: 'Local wrangler dev' },
  ],
  tags: [
    { name: 'health' },
    { name: 'auth' },
    { name: 'api-keys' },
    { name: 'apps' },
    { name: 'database' },
    { name: 'ai' },
    { name: 'events' },
    { name: 'webhooks' },
    { name: 'profile' },
    { name: 'admin' },
  ],
  paths: {
    /* health */
    '/': {
      get: { tags: ['health'], summary: 'Service heartbeat', security: [],
        responses: { 200: { description: 'version, uptime, env, D1 status' } } },
    },
    /* auth */
    '/api/v1/auth/register': {
      post: { tags: ['auth'], summary: 'Register — returns access token + default API key',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Register' } } } },
        responses: { 200: { $ref: '#/components/responses/Auth' }, 400: { $ref: '#/components/responses/Error' }, 409: { $ref: '#/components/responses/Error' } } },
    },
    '/api/v1/auth/login': {
      post: { tags: ['auth'], summary: 'Login — default key returned here too',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Register' } } } },
        responses: { 200: { $ref: '#/components/responses/Auth' }, 401: { $ref: '#/components/responses/Error' } } },
    },
    '/api/v1/auth/refresh': {
      post: { tags: ['auth'], summary: 'New token pair from a refresh token', security: [],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['refresh_token'], properties: { refresh_token: { type: 'string' } } } } } },
        responses: { 200: { $ref: '#/components/responses/Auth' }, 401: { $ref: '#/components/responses/Error' } } },
    },
    '/api/v1/auth/me': {
      get: { tags: ['auth'], summary: 'The authenticated user', responses: { 200: { description: 'user' }, 401: { $ref: '#/components/responses/Error' } } },
    },
    '/api/v1/auth/send-otp': {
      post: { tags: ['auth'], summary: 'Email an OTP code (10 min TTL)', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['email'], properties: { email: { type: 'string' } } } } } }, responses: { 200: { description: 'otp_sent' }, 400: { $ref: '#/components/responses/Error' } } },
    },
    '/api/v1/auth/verify-otp': {
      post: { tags: ['auth'], summary: 'Verify an OTP code', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['email', 'code'], properties: { email: { type: 'string' }, code: { type: 'string' } } } } } }, responses: { 200: { description: 'verified' }, 400: { $ref: '#/components/responses/Error' } } },
    },
    '/api/v1/auth/change-password': {
      post: { tags: ['auth'], summary: 'Change password', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['old_password', 'new_password'], properties: { old_password: { type: 'string' }, new_password: { type: 'string', minLength: 8 } } } } } }, responses: { 200: { description: 'ok' }, 401: { $ref: '#/components/responses/Error' } } },
    },
    '/api/v1/auth/logout': {
      post: { tags: ['auth'], summary: 'Forget this session', responses: { 200: { description: 'ok' } } },
    },
    '/api/v1/auth/logout-all': {
      post: { tags: ['auth'], summary: 'Revoke every refresh token', responses: { 200: { description: 'ok' } } },
    },
    /* api keys */
    '/api/v1/auth/api-keys': {
      get: { tags: ['api-keys'], summary: 'List your API keys (masked)', responses: { 200: { description: 'keys' } } },
      post: { tags: ['api-keys'], summary: 'Create an API key (optionally app-scoped) — shown ONCE',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { name: { type: 'string' }, app_id: { type: ['string', 'null'] } } } } } },
        responses: { 200: { description: '{ key }' } } },
    },
    '/api/v1/auth/api-keys/default': {
      get: { tags: ['api-keys'], summary: 'Metadata for your owner-class default key', responses: { 200: { description: 'key' } } },
    },
    '/api/v1/auth/api-keys/default/rotate': {
      post: { tags: ['api-keys'], summary: 'Rotate the default key — new secret returned once', responses: { 200: { description: '{ key }' } } },
    },
    '/api/v1/auth/api-keys/{id}': {
      delete: { tags: ['api-keys'], summary: 'Revoke a key', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'ok' } } },
    },
    /* apps */
    '/api/v1/apps': {
      get: { tags: ['apps'], summary: 'List your apps', responses: { 200: { description: 'apps' } } },
      post: { tags: ['apps'], summary: 'Create an app namespace', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['name', 'slug'], properties: { name: { type: 'string' }, slug: { type: 'string' } } } } } }, responses: { 200: { description: '{ app }' }, 409: { $ref: '#/components/responses/Error' } } },
    },
    '/api/v1/apps/{id}': {
      get: { tags: ['apps'], summary: 'App detail', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'app' }, 404: { $ref: '#/components/responses/Error' } } },
      delete: { tags: ['apps'], summary: 'Delete app (keys survive, un-scoped)', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'ok' } } },
    },
    '/api/v1/apps/{id}/keys': {
      post: { tags: ['apps'], summary: 'Mint an app-scoped key — shown ONCE', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { name: { type: 'string' } } } } } }, responses: { 200: { description: '{ key }' } } },
    },
    /* database */
    '/api/v1/db/items': {
      get: { tags: ['database'], summary: 'List your items (app-scoped for app keys)', responses: { 200: { description: 'items' } } },
      post: { tags: ['database'], summary: 'Create an item — any JSON shape', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['name'], properties: { name: { type: 'string' } }, additionalProperties: true } } } }, responses: { 200: { description: '{ item }' }, 403: { $ref: '#/components/responses/Error' } } },
    },
    '/api/v1/db/items/{id}': {
      get: { tags: ['database'], summary: 'Fetch one item', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'item' }, 404: { $ref: '#/components/responses/Error' } } },
      delete: { tags: ['database'], summary: 'Soft-delete an item', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'ok' } } },
    },
    /* ai */
    '/api/v1/ai/chat': {
      post: { tags: ['ai'], summary: 'Chat — SSE stream (stream:false → one JSON reply)',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['message'], properties: { message: { type: 'string' }, model: { type: 'string', default: '@cf/meta/llama-3.1-8b-instruct' }, stream: { type: 'boolean', default: true }, conversation_id: { type: ['string', 'null'] } } } } } },
        responses: { 200: { description: 'SSE event-stream, or {reply, conversation_id} when stream:false' }, 429: { $ref: '#/components/responses/Error' } } },
    },
    '/api/v1/ai/embed': {
      post: { tags: ['ai'], summary: 'Embedding vector (BGE, 768-dim)', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } } } } }, responses: { 200: { description: 'vector' }, 429: { $ref: '#/components/responses/Error' } } },
    },
    '/api/v1/ai/models': {
      get: { tags: ['ai'], summary: 'Model catalog + daily quotas (public)', security: [], responses: { 200: { description: 'models' } } },
    },
    '/api/v1/ai/quota': {
      get: { tags: ['ai'], summary: 'Your per-key AI usage', responses: { 200: { description: 'usage' } } },
    },
    '/api/v1/ai/conversations': {
      get: { tags: ['ai'], summary: 'Your chat threads', responses: { 200: { description: 'conversations' } } },
      post: { tags: ['ai'], summary: 'Start a persistent chat thread', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { title: { type: 'string' } } } } } }, responses: { 200: { description: '{ conversation }' } } },
    },
    '/api/v1/ai/conversations/{id}': {
      get: { tags: ['ai'], summary: 'Thread + messages', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'messages' }, 404: { $ref: '#/components/responses/Error' } } },
      patch: { tags: ['ai'], summary: 'Rename / archive a thread', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { title: { type: 'string' }, archived: { type: 'boolean' } } } } } }, responses: { 200: { description: 'ok' } } },
      delete: { tags: ['ai'], summary: 'Delete a thread', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'ok' } } },
    },
    '/api/v1/ai/conversations/{id}/messages': {
      get: { tags: ['ai'], summary: 'Full message history of a thread', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'messages' } } },
    },
    '/api/v1/ai/memory': {
      get: { tags: ['ai'], summary: 'Facts remembered about you', responses: { 200: { description: 'memories' } } },
      post: { tags: ['ai'], summary: 'Remember a fact', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['content'], properties: { content: { type: 'string' } } } } } }, responses: { 200: { description: '{ memory }' }, 429: { $ref: '#/components/responses/Error' } } },
    },
    '/api/v1/ai/memory/{id}': {
      delete: { tags: ['ai'], summary: 'Forget a fact', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'ok' } } },
    },
    '/v1/chat/completions': {
      post: { tags: ['ai'], summary: 'OpenAI-compatible chat (works with the OpenAI SDK)',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['model', 'messages'], properties: { model: { type: 'string' }, messages: { type: 'array', items: { type: 'object', properties: { role: { type: 'string' }, content: { type: 'string' } }, required: ['role', 'content'] } }, stream: { type: 'boolean', default: false } } } } } },
        responses: { 200: { description: 'OpenAI-shaped completion (SSE when stream:true)' }, 429: { $ref: '#/components/responses/Error' } } },
    },
    '/v1/models': {
      get: { tags: ['ai'], summary: 'OpenAI-compatible model list', security: [], responses: { 200: { description: 'models' } } },
    },
    /* events / real-time bus */
    '/api/v1/{app}/events': {
      get: { tags: ['events'], summary: 'SSE stream of live events for one app', parameters: [{ name: 'app', in: 'path', required: true, description: 'App slug or "public"', schema: { type: 'string' } }], responses: { 200: { description: 'text/event-stream' } } },
    },
    '/api/v1/events/history': {
      get: { tags: ['events'], summary: 'Recent events (JWT or key)', responses: { 200: { description: 'events' } } },
    },
    '/api/v1/sync/changes': {
      get: { tags: ['events'], summary: 'Cursor sync — what changed since a cursor', parameters: [{ name: 'since', in: 'query', schema: { type: 'string' } }], responses: { 200: { description: 'changes + next cursor' } } },
    },
    /* webhooks */
    '/api/v1/webhooks': {
      get: { tags: ['webhooks'], summary: 'List your subscriptions (secrets masked)', responses: { 200: { description: 'webhooks' } } },
      post: { tags: ['webhooks'], summary: 'Subscribe an https URL — secret shown ONCE',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['url', 'events'], properties: { url: { type: 'string', description: 'https only' }, events: { type: 'array', items: { type: 'string' } }, description: { type: 'string' } } } } } },
        responses: { 200: { description: '{ webhook, secret }' }, 400: { $ref: '#/components/responses/Error' } } },
    },
    '/api/v1/webhooks/events': {
      get: { tags: ['webhooks'], summary: 'Subscribable event catalog (public info)', security: [], responses: { 200: { description: 'event_types' } } },
    },
    '/api/v1/webhooks/{id}': {
      get: { tags: ['webhooks'], summary: 'Detail + recent deliveries', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'webhook' }, 404: { $ref: '#/components/responses/Error' } } },
      patch: { tags: ['webhooks'], summary: 'Update url/events or pause/resume', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { url: { type: 'string' }, events: { type: 'array', items: { type: 'string' } }, active: { type: 'boolean' }, description: { type: 'string' } } } } } }, responses: { 200: { description: 'ok' } } },
      delete: { tags: ['webhooks'], summary: 'Delete (pending cancelled, delivered history kept)', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'ok' } } },
    },
    '/api/v1/webhooks/{id}/deliveries': {
      get: { tags: ['webhooks'], summary: 'The outbox: status, attempts, http code, error, next retry', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'deliveries' } } },
    },
    '/api/v1/webhooks/{id}/test': {
      post: { tags: ['webhooks'], summary: 'Synchronous signed test POST → returns the HTTP result', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: '{ http_status }' } } },
    },
    /* profile + avatars (B2) */
    '/api/v1/profile': {
      get: { tags: ['profile'], summary: 'Your profile', responses: { 200: { description: 'profile' } } },
      patch: { tags: ['profile'], summary: 'Update profile fields', requestBody: { content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } } }, responses: { 200: { description: 'profile' } } },
    },
    '/api/v1/profile/avatar/upload': {
      post: { tags: ['profile'], summary: 'Avatar upload (through the Worker; B2 bucket CORS is GET-only)', requestBody: { content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } } }, responses: { 200: { description: 'ok' } } },
    },
    '/api/v1/profile/avatar/display-url': {
      get: { tags: ['profile'], summary: 'Short-lived signed read URL for your avatar', responses: { 200: { description: '{ display_url, expires_in }' } } },
    },
    '/api/v1/profile/avatar/upload-url': {
      get: { tags: ['profile'], summary: 'Direct-to-B2 upload URL (one-shot)', responses: { 200: { description: '{ upload_url }' } } },
    },
    '/api/v1/profile/avatar': {
      get: { tags: ['profile'], summary: 'Fetch your avatar image bytes', responses: { 200: { description: 'image' } } },
    },
    /* admin (admin role only) */
    '/api/v1/admin/stats': {
      get: { tags: ['admin'], summary: 'Server-wide stats', responses: { 200: { description: 'stats' }, 403: { $ref: '#/components/responses/Error' } } },
    },
    '/api/v1/admin/users': {
      get: { tags: ['admin'], summary: 'User list', responses: { 200: { description: 'users' } } },
    },
    '/api/v1/admin/users/{id}/role': {
      post: { tags: ['admin'], summary: 'Change a user role', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['role'], properties: { role: { type: 'string', enum: ['user', 'admin'] } } } } } }, responses: { 200: { description: 'ok' } } },
    },
    '/api/v1/admin/users/{id}': {
      get: { tags: ['admin'], summary: 'User detail', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'user' } } },
    },
    '/api/v1/admin/logs': {
      get: { tags: ['admin'], summary: 'Request logs', responses: { 200: { description: 'logs' } } },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', description: 'JWT access token or API key' },
      apiKeyAuth: { type: 'apiKey', in: 'header', name: 'X-API-Key', description: 'App-scoped API key' },
    },
    responses: {
      Auth: { description: 'Auth result', content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthResult' } } } },
      Error: { description: 'Error', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
    },
    schemas: {
      Error: { type: 'object', properties: { error: { type: 'string' } } },
      Register: { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string', format: 'email' }, password: { type: 'string', minLength: 8 } } },
      AuthResult: {
        type: 'object',
        properties: {
          access_token: { type: 'string' },
          refresh_token: { type: 'string' },
          token_type: { type: 'string' },
          expires_in: { type: 'number' },
          user: { type: 'object', additionalProperties: true },
          default_key: { type: 'object', additionalProperties: true, description: 'Present after register/login for this session' },
        },
      },
    },
  },
}