/**
 * Pure routing and auth helpers for the LLM streaming proxy.
 *
 * Everything here is side-effect free and unit-testable in plain Node: no
 * Lambda runtime, no `fetch`, no environment read at import time. The handler
 * supplies the environment, so the mapping from a browser path to an upstream
 * URL and a set of server-side headers can be tested exhaustively.
 *
 * Wire format is passed through untouched: this module only decides *where* a
 * request goes and *which* headers survive, never how a vendor response is
 * shaped.
 */
import { createHash, timingSafeEqual } from 'node:crypto'

/** The three prefixes the proxy exposes. */
export type UpstreamId = 'openai' | 'anthropic' | 'compat'

export interface UpstreamRoute {
  readonly id: UpstreamId
  /** Browser-facing path prefix, e.g. `/openai`. */
  readonly prefix: string
  /** Env var that can override the upstream base URL (tests, self-hosting). */
  readonly upstreamEnv: string
  /** Official upstream base URL. `compat` has none and must be configured. */
  readonly defaultUpstream?: string
}

/**
 * Route table. Order matters only for readability: prefixes are matched with a
 * `/` boundary, so `/openaiish` never matches `/openai`.
 */
export const UPSTREAM_ROUTES: readonly UpstreamRoute[] = Object.freeze([
  {
    id: 'openai',
    prefix: '/openai',
    upstreamEnv: 'OPENAI_UPSTREAM',
    defaultUpstream: 'https://api.openai.com',
  },
  {
    id: 'anthropic',
    prefix: '/anthropic',
    upstreamEnv: 'ANTHROPIC_UPSTREAM',
    defaultUpstream: 'https://api.anthropic.com',
  },
  {
    id: 'compat',
    prefix: '/compat',
    upstreamEnv: 'OPENAI_COMPATIBLE_UPSTREAM',
  },
])

/** Browser headers that may be forwarded upstream (lowercase). */
export const FORWARDED_REQUEST_HEADERS: readonly string[] = Object.freeze([
  'accept',
  'content-type',
  'anthropic-version',
  'anthropic-beta',
  'openai-organization',
  'openai-project',
])

/**
 * Browser credential headers. They are always dropped: the proxy token is not a
 * provider key and a client-supplied provider key must never reach the vendor.
 */
export const STRIPPED_REQUEST_HEADERS: readonly string[] = Object.freeze([
  'authorization',
  'x-api-key',
  'x-proxy-token',
  'anthropic-dangerous-direct-browser-access',
])

/** Headers a browser preflight must be allowed to request. */
export const CORS_ALLOW_HEADERS: readonly string[] = Object.freeze([
  'authorization',
  'content-type',
  'x-api-key',
  'x-proxy-token',
  'anthropic-version',
  'anthropic-beta',
  'anthropic-dangerous-direct-browser-access',
])

export const CORS_ALLOW_METHODS = 'POST, OPTIONS'

/** Anthropic rejects requests without a version header. */
export const DEFAULT_ANTHROPIC_VERSION = '2023-06-01'

export type ProxyEnv = Record<string, string | undefined>

/** Lowercase header names, keeping the first value for a repeated name. */
export function normalizeHeaders(
  headers: Record<string, string | undefined> | undefined | null,
): Record<string, string> {
  const normalized: Record<string, string> = {}
  if (!headers) return normalized
  for (const [name, value] of Object.entries(headers)) {
    if (typeof value !== 'string') continue
    const key = name.toLowerCase()
    if (!(key in normalized)) normalized[key] = value
  }
  return normalized
}

/** Match a request path against the route table with a `/` boundary. */
export function resolveRoute(path: string): UpstreamRoute | undefined {
  return UPSTREAM_ROUTES.find(
    (route) => path === route.prefix || path.startsWith(`${route.prefix}/`),
  )
}

/** Resolve a route's base URL: env override first, then the official default. */
export function upstreamBaseUrl(route: UpstreamRoute, env: ProxyEnv): string | undefined {
  const override = env[route.upstreamEnv]?.trim()
  if (override) return override.replace(/\/+$/, '')
  return route.defaultUpstream
}

/**
 * Build the upstream URL by replacing the route prefix with the base URL. The
 * rest of the path (including `/v1`) and the raw query string are preserved.
 */
export function buildUpstreamUrl(
  route: UpstreamRoute,
  path: string,
  query: string,
  env: ProxyEnv,
): string | undefined {
  const base = upstreamBaseUrl(route, env)
  if (!base) return undefined
  const rest = path.slice(route.prefix.length) || '/'
  return `${base}${rest}${query ? `?${query}` : ''}`
}

/**
 * Keep only allowlisted request headers. This is a strict allowlist rather than
 * a denylist so a new browser header cannot leak upstream by default.
 */
export function filterRequestHeaders(headers: Record<string, string>): Record<string, string> {
  const forwarded: Record<string, string> = {}
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = headers[name]
    if (typeof value === 'string' && value.length > 0) forwarded[name] = value
  }
  return forwarded
}

export interface UpstreamAuthResult {
  ok: boolean
  headers?: Record<string, string>
  /** Safe to return to the client: never contains a key. */
  message?: string
}

/**
 * Build the final upstream headers: allowlisted client headers plus the
 * server-side credential for the route. Client credentials were already
 * removed by the allowlist.
 */
export function applyUpstreamAuth(
  route: UpstreamRoute,
  headers: Record<string, string>,
  env: ProxyEnv,
): UpstreamAuthResult {
  const forwarded = filterRequestHeaders(headers)

  if (route.id === 'anthropic') {
    const key = env.ANTHROPIC_API_KEY?.trim()
    if (!key) return { ok: false, message: 'Anthropic is not configured on the proxy' }
    forwarded['x-api-key'] = key
    if (!forwarded['anthropic-version']) {
      forwarded['anthropic-version'] = DEFAULT_ANTHROPIC_VERSION
    }
    return { ok: true, headers: forwarded }
  }

  const key = (route.id === 'openai' ? env.OPENAI_API_KEY : env.OPENAI_COMPATIBLE_API_KEY)?.trim()
  if (route.id === 'openai' && !key) {
    return { ok: false, message: 'OpenAI is not configured on the proxy' }
  }
  // A compatible upstream may be keyless (a Lambda-reachable local model).
  if (key) forwarded['authorization'] = `Bearer ${key}`
  return { ok: true, headers: forwarded }
}

/**
 * Read the proxy token from the headers the browser already sends for a key:
 * `authorization: Bearer …` (OpenAI schema) or `x-api-key` (Anthropic). An
 * explicit `x-proxy-token` is accepted too, which keeps non-browser clients and
 * the local harness simple.
 */
export function extractProxyToken(headers: Record<string, string>): string | undefined {
  const authorization = headers['authorization']?.trim()
  if (authorization) {
    const match = /^Bearer\s+(.+)$/i.exec(authorization)
    if (match?.[1]) return match[1].trim()
  }
  return headers['x-api-key']?.trim() || headers['x-proxy-token']?.trim() || undefined
}

/**
 * Constant-time token comparison. Both values are hashed first so the
 * comparison itself cannot leak the expected token's length. An unset expected
 * token fails closed.
 */
export function isValidProxyToken(
  provided: string | undefined,
  expected: string | undefined,
): boolean {
  if (!provided || !expected) return false
  const providedDigest = createHash('sha256').update(provided).digest()
  const expectedDigest = createHash('sha256').update(expected).digest()
  return timingSafeEqual(providedDigest, expectedDigest)
}

/** CORS headers for success, error and preflight responses. */
export function corsHeaders(env: ProxyEnv): Record<string, string> {
  return {
    'access-control-allow-origin': env.ALLOWED_ORIGIN?.trim() || '*',
    'access-control-allow-methods': CORS_ALLOW_METHODS,
    'access-control-allow-headers': CORS_ALLOW_HEADERS.join(', '),
    'access-control-max-age': '86400',
    vary: 'origin',
  }
}
