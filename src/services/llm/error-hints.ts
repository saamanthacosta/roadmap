/**
 * Classify a provider failure into an actionable hint kind.
 *
 * The card's copy names the setting most likely to fix the problem, so this
 * helper is the single place that knows the heuristics. Matching is
 * conservative and case-insensitive: the category/status decide first, then a
 * short, documented token list over the provider body or the raw error message.
 *
 * The raw message is used for classification only — it is never returned or
 * rendered, so a token match cannot echo provider text into the UI.
 */
import type { ProviderErrorCode } from './types'

/** Actionable categories a failed turn can fall into. */
export type ProviderFailureKind =
  | 'missing-key'
  | 'auth'
  | 'model'
  | 'base-url'
  | 'network'
  | 'timeout'
  | 'rate-limit'
  | 'provider'
  | 'generic'

export interface ProviderFailure {
  code?: ProviderErrorCode
  status?: number
  /** Provider response body (safe to show). */
  detail?: string
  /** Raw `ProviderError.message`; classification only, never rendered. */
  message?: string
}

export interface ProviderFailureHint {
  kind: ProviderFailureKind
  /** True when the fix lives in the AI settings modal. */
  showSettingsAction: boolean
}

/** Kinds whose fix is normally the API key, model or base URL. */
const SETTINGS_KINDS: ReadonlySet<ProviderFailureKind> = new Set([
  'missing-key',
  'auth',
  'model',
  'base-url',
])

/** No key was supplied, so no request was made. */
const MISSING_KEY_TOKENS = [
  'requires an api key',
  'api key is required',
  'missing api key',
  'no api key',
]

/** The provider's connect/headers timeout, distinct from a refused connection. */
const TIMEOUT_TOKENS = ['timed out', 'timeout']

/** Body/message wording that points at the model name rather than the URL. */
const MODEL_TOKENS = ['model_not_found', 'model not found', 'unknown model', 'invalid model']

/** Body/message wording that points at an auth problem. */
const AUTH_TOKENS = ['unauthorized', 'forbidden', 'invalid api key', 'invalid key', 'authentication']

/** Body/message wording that points at throttling. */
const RATE_TOKENS = ['rate limit', 'rate_limit', 'too many requests', 'quota']

const GENERIC_HINT: ProviderFailureHint = { kind: 'generic', showSettingsAction: false }

function hint(kind: ProviderFailureKind): ProviderFailureHint {
  return { kind, showSettingsAction: SETTINGS_KINDS.has(kind) }
}

function includesAny(haystack: string, tokens: string[]): boolean {
  return tokens.some((token) => haystack.includes(token))
}

/**
 * Classify a failure into a hint kind plus whether the settings action applies.
 *
 * Never throws and never returns provider text, so it is safe to call from the
 * view with untrusted bodies.
 */
export function describeProviderFailure(failure: ProviderFailure): ProviderFailureHint {
  const { code, status } = failure
  const haystack = `${failure.detail ?? ''} ${failure.message ?? ''}`.toLowerCase()

  // A keyless pre-request failure has no status, so it can be told apart from a
  // server-side 401. A transport timeout likewise has no HTTP status.
  if (status === undefined && includesAny(haystack, MISSING_KEY_TOKENS)) {
    return hint('missing-key')
  }
  if (
    (code === undefined || code === 'network') &&
    includesAny(haystack, TIMEOUT_TOKENS)
  ) {
    return hint('timeout')
  }

  if (code === 'auth' || status === 401 || status === 403) return hint('auth')
  if (code === 'rate_limit' || status === 429) return hint('rate-limit')

  // A recognizable model phrase wins at any status (includes in-stream errors).
  if (includesAny(haystack, MODEL_TOKENS)) return hint('model')

  // A 400/404/422 whose body mentions the model is a model problem; a bare 404
  // is far more likely a wrong Base URL (for example a missing `/v1`).
  if (status === 404) {
    return haystack.includes('model') ? hint('model') : hint('base-url')
  }
  if (status === 400 || status === 422) {
    return haystack.includes('model') ? hint('model') : hint('generic')
  }

  if (code === 'network') return hint('network')
  if (code === 'provider' || (status !== undefined && status >= 500)) return hint('provider')

  if (includesAny(haystack, AUTH_TOKENS)) return hint('auth')
  if (includesAny(haystack, RATE_TOKENS)) return hint('rate-limit')

  return GENERIC_HINT
}
