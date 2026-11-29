/**
 * Same-origin HTTP surface for the sidebar half.
 *
 * Security model (default deny), mirroring the other workspace plugins:
 *  1. every request must carry `x-dsh-ai-analyze: 1`, a custom header a
 *     cross-site "simple request" cannot set, and this server never emits
 *     CORS headers;
 *  2. the Host header must be loopback; when an Origin is present it must be
 *     the same loopback origin (or the desktop shell protocol);
 *  3. responses are `no-store` + `nosniff` + `no-referrer`.
 *
 *   GET  /.dsh-ai-analyze/health              → dependency + config diagnostics
 *   GET  /.dsh-ai-analyze/sessions            → live sessions with the latest verdict
 *   GET  /.dsh-ai-analyze/state?sessionId=…   → one snapshot (watch=1 marks it watched)
 *   POST /.dsh-ai-analyze/analyze             → { sessionId, force? } run the observer now
 */

/** Route prefix shared with client.js. */
export const ROUTE_PREFIX = '/.dsh-ai-analyze'

/** Local-client header name and value. */
const CLIENT_HEADER = 'x-dsh-ai-analyze'
const CLIENT_HEADER_VALUE = '1'

/** POST body cap. */
const BODY_LIMIT_BYTES = 16 * 1024

/** Loopback host names. */
const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]'])

/**
 * Normalize `host[:port]` into one loopback identity.
 * @param {string} authority Host header value.
 * @returns {string | null}
 */
function loopbackAuthority(authority) {
  try {
    const parsed = new URL(`http://${authority}`)
    if (!LOOPBACK_HOSTNAMES.has(parsed.hostname.toLowerCase())) return null
    return `loopback:${parsed.port === '' ? '80' : parsed.port}`
  } catch {
    return null
  }
}

/**
 * Whether the request comes from this machine's page (or the desktop shell).
 * @param {import('node:http').IncomingMessage} request
 * @returns {boolean}
 */
function isTrustedRequest(request) {
  const host = request.headers.host
  const hostKey = host === undefined ? null : loopbackAuthority(host)
  if (hostKey === null) return false
  const origin = request.headers.origin
  if (origin === undefined || origin === '') return true
  try {
    const parsed = new URL(origin)
    if (parsed.protocol === 'dsh-app:') return true
    return loopbackAuthority(parsed.host) === hostKey
  } catch {
    return false
  }
}

/**
 * @param {import('node:http').IncomingMessage} request
 * @param {import('node:http').ServerResponse} response
 * @param {number} status
 * @param {unknown} body
 * @param {Record<string, string>} [extraHeaders]
 */
function sendJson(response, status, body, extraHeaders) {
  const payload = JSON.stringify(body)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'content-length': Buffer.byteLength(payload),
    ...(extraHeaders || {}),
  })
  response.end(payload)
}

/**
 * Reject any request that is not a local page access.
 * @param {import('node:http').IncomingMessage} request
 * @param {import('node:http').ServerResponse} response
 * @returns {boolean}
 */
function requireLocalClient(request, response) {
  const header = request.headers[CLIENT_HEADER]
  if (typeof header !== 'string' || header !== CLIENT_HEADER_VALUE) {
    sendJson(response, 403, {
      ok: false,
      error: { code: 'FORBIDDEN_CLIENT', message: 'Missing local client header.' },
    })
    return false
  }
  if (!isTrustedRequest(request)) {
    sendJson(response, 403, {
      ok: false,
      error: { code: 'UNTRUSTED_ORIGIN', message: 'Only local page requests are accepted.' },
    })
    return false
  }
  return true
}

/**
 * Read a JSON object body.
 * @param {import('node:http').IncomingMessage} request
 * @returns {Promise<Record<string, unknown>>}
 */
async function readJsonBody(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > BODY_LIMIT_BYTES) throw new Error('Request body too large.')
    chunks.push(buffer)
  }
  if (chunks.length === 0) return {}
  let parsed
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new Error('Request body is not valid JSON.')
  }
  return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
}

/**
 * Normalize an optional output-style request.
 * @param {string | null} value query or body value.
 * @returns {'plain' | 'professional' | undefined}
 */
function styleOf(value) {
  return value === 'plain' || value === 'professional' ? value : undefined
}

/**
 * Build the route handler.
 * @param {ReturnType<import('./engine.js').createAnalyzeEngine>} engine observation engine.
 * @returns {(request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse) => Promise<void>}
 */
export function createAnalyzeRouteHandler(engine) {
  return async function handler(request, response) {
    if (!requireLocalClient(request, response)) return

    const url = new URL(request.url || '/', 'http://localhost')
    const pathname = url.pathname

    if (pathname === `${ROUTE_PREFIX}/health`) {
      if (request.method !== 'GET') {
        sendJson(response, 405, { ok: false, error: { code: 'METHOD_NOT_ALLOWED' } }, { allow: 'GET' })
        return
      }
      sendJson(response, 200, engine.health())
      return
    }

    if (pathname === `${ROUTE_PREFIX}/sessions`) {
      if (request.method !== 'GET') {
        sendJson(response, 405, { ok: false, error: { code: 'METHOD_NOT_ALLOWED' } }, { allow: 'GET' })
        return
      }
      sendJson(response, 200, { ok: true, sessions: engine.listSessions() })
      return
    }

    if (pathname === `${ROUTE_PREFIX}/state`) {
      if (request.method !== 'GET') {
        sendJson(response, 405, { ok: false, error: { code: 'METHOD_NOT_ALLOWED' } }, { allow: 'GET' })
        return
      }
      const sessionId = url.searchParams.get('sessionId')
      if (typeof sessionId !== 'string' || sessionId.trim() === '') {
        sendJson(response, 400, { ok: false, error: { code: 'INVALID_SESSION', message: 'sessionId is required.' } })
        return
      }
      const id = sessionId.trim()
      const style = styleOf(url.searchParams.get('style'))
      const gapRaw = url.searchParams.get('gap')
      const gap = gapRaw === null ? undefined : Number(gapRaw)
      const initial = engine.snapshot(id, { style })
      if (initial === null) {
        sendJson(response, 200, { ok: false, error: { code: 'SESSION_UNKNOWN', message: 'This session is no longer live.' } })
        return
      }
      const watch = url.searchParams.get('watch') === '1'
      let snapshot = initial
      if (watch) {
        engine.watch(id, Number.isFinite(gap) ? gap : undefined)
        void engine.maybeAnalyze(id).catch(() => {})
        // Re-read so the response already reports the applied cadence instead
        // of the previous poll's value.
        snapshot = engine.snapshot(id, { style }) || initial
      }
      sendJson(response, 200, snapshot)
      return
    }

    if (pathname === `${ROUTE_PREFIX}/analyze`) {
      if (request.method !== 'POST') {
        sendJson(response, 405, { ok: false, error: { code: 'METHOD_NOT_ALLOWED' } }, { allow: 'POST' })
        return
      }
      let body
      try {
        body = await readJsonBody(request)
      } catch (error) {
        sendJson(response, 400, {
          ok: false,
          error: { code: 'INVALID_BODY', message: error instanceof Error ? error.message : String(error) },
        })
        return
      }
      const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : ''
      if (sessionId === '') {
        sendJson(response, 400, { ok: false, error: { code: 'INVALID_SESSION', message: 'sessionId is required.' } })
        return
      }
      const style = styleOf(typeof body.style === 'string' ? body.style : null)
      const snapshot = engine.snapshot(sessionId, { style })
      if (snapshot === null) {
        sendJson(response, 404, { ok: false, error: { code: 'SESSION_UNKNOWN', message: 'This session is no longer live.' } })
        return
      }
      const force = body.force !== false
      void engine.maybeAnalyze(sessionId, { force }).catch(() => {})
      sendJson(response, 202, { ok: true, accepted: true })
      return
    }

    sendJson(response, 404, { ok: false, error: { code: 'NOT_FOUND', message: 'Unknown endpoint.' } })
  }
}
