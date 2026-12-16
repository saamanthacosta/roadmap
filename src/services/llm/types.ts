/**
 * Normalized, provider-agnostic types for the LLM adapter layer.
 *
 * Nothing in this module knows about a specific vendor: chat code imports these
 * types plus the registry and never branches on provider id.
 */

/** Roles a chat message may carry. `system` is supported by every adapter. */
export type ChatRole = 'system' | 'user' | 'assistant'

/** A single normalized chat message. */
export interface ChatMessage {
  role: ChatRole
  content: string
}

/** A normalized chat request. Provider-specific fields are derived by adapters. */
export interface ChatRequest {
  messages: ChatMessage[]
  /** Overrides the provider default model for this call. */
  model?: string
  /** Sampling temperature, forwarded when the provider supports it. */
  temperature?: number
  /** Maximum tokens to generate, forwarded when the provider supports it. */
  maxTokens?: number
}

/**
 * Normalized reason a streamed response ended, so callers never read a vendor
 * field (`finish_reason`, `stop_reason`, …). Adapters map their own values onto
 * this union; anything unrecognized becomes `other`.
 */
export type StopReason = 'stop' | 'length' | 'content_filter' | 'tool_call' | 'other'

/** One increment of a streamed response. */
export interface StreamDelta {
  /** The incremental text produced by this delta. */
  text: string
  /** True on the terminal delta when the provider explicitly signals completion. */
  done?: boolean
  /** Normalized stop reason, carried on the terminal delta when the provider reports one. */
  stopReason?: StopReason
}

/**
 * Configuration for a single call, injected by the caller.
 *
 * There is deliberately no hidden source: adapters never read the settings
 * panel, `localStorage`, `import.meta.env` or `.env`. Anything omitted falls
 * back to the registry metadata defaults for the chosen provider.
 */
export interface ProviderConfig {
  /** Provider API key. Omitted or empty for keyless local endpoints. */
  apiKey?: string
  /** Overrides the provider default base URL (must include the version prefix, e.g. `/v1`). */
  baseUrl?: string
  /** Overrides the provider default model. */
  model?: string
}

/** Machine-readable error categories shared by every adapter. */
export type ProviderErrorCode =
  | 'auth'
  | 'rate_limit'
  | 'network'
  | 'bad_request'
  | 'provider'

export interface ProviderErrorOptions {
  /** HTTP status, when the failure came from a non-2xx response. */
  status?: number
  /**
   * Provider response body, trimmed and capped by the mapper. Shown to the user
   * in a disclosure; it never contains request headers or the API key.
   */
  detail?: string
  /** The underlying cause, preserved for diagnostics. */
  cause?: unknown
}

/**
 * The single error type the layer throws. Consumers can rely on `code` rather
 * than parsing messages or inspecting raw `fetch` rejections.
 */
export class ProviderError extends Error {
  readonly code: ProviderErrorCode
  readonly status?: number
  /** Provider body, safe to show in a disclosure; headers and keys are never included. */
  readonly detail?: string

  constructor(code: ProviderErrorCode, message: string, options: ProviderErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause })
    this.name = 'ProviderError'
    this.code = code
    if (options.status !== undefined) this.status = options.status
    if (options.detail !== undefined) this.detail = options.detail
    Object.setPrototypeOf(this, new.target.prototype)
  }
}

/**
 * The contract every adapter satisfies. Switching provider changes only which
 * adapter is invoked from the registry — no vendor conditionals at the call site.
 */
export interface LLMProvider {
  /** Stable id used as the registry key, e.g. `openai`. */
  readonly id: string
  /** Human-readable label for UI selectors. */
  readonly label: string
  /** Model used when `ProviderConfig.model` is omitted. */
  readonly defaultModel: string
  /** Base URL used when `ProviderConfig.baseUrl` is omitted. */
  readonly defaultBaseUrl: string
  /** When true, an empty/absent `apiKey` fails fast with `ProviderError('auth')`. */
  readonly requiresApiKey: boolean
  /**
   * Stream a completion as normalized deltas.
   *
   * Throws a typed `ProviderError` on failure and returns an empty stream (no
   * throw) when `signal` is already aborted.
   */
  stream(req: ChatRequest, config: ProviderConfig, signal: AbortSignal): AsyncIterable<StreamDelta>
}
