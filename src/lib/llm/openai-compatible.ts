/**
 * OpenAI-compatible adapter.
 *
 * One adapter covers every server that speaks the OpenAI `/chat/completions`
 * schema, reached through a caller-supplied base URL: Groq, OpenRouter, Together,
 * Ollama and LM Studio. The key is optional so keyless local endpoints work.
 *
 * `openai.ts` is a thin preset of this adapter (fixed official base URL, key
 * required), which keeps the request/stream/error logic in exactly one place.
 */
import { openEventStream } from './transport'
import {
  ProviderError,
  type ChatRequest,
  type LLMProvider,
  type ProviderConfig,
  type StopReason,
  type StreamDelta,
} from './types'

/**
 * Map an OpenAI-schema `finish_reason` onto the normalized `StopReason`.
 * Unrecognized values (including a missing reason) become `other`.
 */
export function mapOpenAIFinishReason(reason: unknown): StopReason {
  switch (reason) {
    case 'stop':
      return 'stop'
    case 'length':
      return 'length'
    case 'content_filter':
      return 'content_filter'
    case 'tool_calls':
      return 'tool_call'
    default:
      return 'other'
  }
}

/** Ollama's OpenAI-compatible endpoint, used when no base URL is supplied. */
export const DEFAULT_OPENAI_COMPATIBLE_BASE_URL = 'http://localhost:11434/v1'
export const DEFAULT_OPENAI_COMPATIBLE_MODEL = 'llama3.1'

export interface OpenAICompatibleOptions {
  id: string
  label: string
  defaultModel: string
  defaultBaseUrl: string
  /** Defaults to false: an OpenAI-compatible endpoint may be keyless. */
  requiresApiKey?: boolean
}

export interface ResolvedProviderConfig {
  apiKey?: string
  baseUrl: string
  model: string
}

/**
 * Apply registry defaults and validate the injected config. Throws
 * `ProviderError('auth')` for a key-required provider with no key, *before* any
 * network call.
 */
export function resolveProviderConfig(
  provider: Pick<LLMProvider, 'label' | 'defaultModel' | 'defaultBaseUrl' | 'requiresApiKey'>,
  config: ProviderConfig,
): ResolvedProviderConfig {
  const apiKey = config.apiKey?.trim() || undefined
  if (provider.requiresApiKey && !apiKey) {
    throw new ProviderError('auth', `${provider.label} requires an API key`)
  }
  return {
    apiKey,
    baseUrl: (config.baseUrl?.trim() || provider.defaultBaseUrl).replace(/\/+$/, ''),
    model: config.model?.trim() || provider.defaultModel,
  }
}

async function* streamChatCompletions(
  provider: LLMProvider,
  resolved: ResolvedProviderConfig,
  req: ChatRequest,
  signal: AbortSignal,
): AsyncGenerator<StreamDelta> {
  if (signal.aborted) return

  const url = `${resolved.baseUrl}/chat/completions`
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (resolved.apiKey) headers['authorization'] = `Bearer ${resolved.apiKey}`

  const body: Record<string, unknown> = {
    model: resolved.model,
    messages: req.messages,
    stream: true,
  }
  if (req.temperature !== undefined) body['temperature'] = req.temperature
  if (req.maxTokens !== undefined) body['max_tokens'] = req.maxTokens

  const frames = await openEventStream(
    url,
    { method: 'POST', headers, body: JSON.stringify(body) },
    { signal },
  )

  for await (const frame of frames) {
    if (signal.aborted) return
    let parsed: unknown
    try {
      parsed = JSON.parse(frame)
    } catch {
      // Tolerate an incomplete or non-JSON frame rather than crashing.
      continue
    }

    const choice = (parsed as { choices?: Array<{ delta?: { content?: unknown }; finish_reason?: unknown }> })
      .choices?.[0]
    const text = choice?.delta?.content
    if (typeof text === 'string' && text.length > 0) {
      yield { text }
    }
    if (choice?.finish_reason) {
      // Carry why the response ended (stop / length / content_filter / tool_call …)
      // so the caller can tell a clean stop from a truncation.
      yield { text: '', done: true, stopReason: mapOpenAIFinishReason(choice.finish_reason) }
      return
    }
  }
}

/** Build an OpenAI-schema provider from a small set of options. */
export function createOpenAICompatibleProvider(options: OpenAICompatibleOptions): LLMProvider {
  const provider: LLMProvider = {
    id: options.id,
    label: options.label,
    defaultModel: options.defaultModel,
    defaultBaseUrl: options.defaultBaseUrl,
    requiresApiKey: options.requiresApiKey ?? false,
    stream(req, config, signal) {
      const resolved = resolveProviderConfig(provider, config)
      return streamChatCompletions(provider, resolved, req, signal)
    },
  }
  return provider
}

/** The `openai-compatible` registry entry. */
export const openAICompatibleProvider: LLMProvider = createOpenAICompatibleProvider({
  id: 'openai-compatible',
  label: 'OpenAI-compatible',
  defaultModel: DEFAULT_OPENAI_COMPATIBLE_MODEL,
  defaultBaseUrl: DEFAULT_OPENAI_COMPATIBLE_BASE_URL,
  requiresApiKey: false,
})
