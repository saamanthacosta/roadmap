/**
 * Anthropic adapter (`/v1/messages`, SSE).
 *
 * Differences from the OpenAI schema handled here:
 * - auth uses `x-api-key` plus an `anthropic-version` header;
 * - browsers require `anthropic-dangerous-direct-browser-access: true` for CORS
 *   from `localhost`;
 * - `max_tokens` is mandatory;
 * - `system` messages are hoisted out of the `messages` array;
 * - the stream carries typed events (`content_block_delta`, `message_stop`).
 */
import { sanitizeDetail } from './errors'
import { openEventStream } from './transport'
import {
  ProviderError,
  type ChatMessage,
  type ChatRequest,
  type LLMProvider,
  type ProviderConfig,
  type StopReason,
  type StreamDelta,
} from './types'

export const ANTHROPIC_BASE_URL = 'https://api.anthropic.com/v1'
export const ANTHROPIC_DEFAULT_MODEL = 'claude-3-5-sonnet-latest'
export const ANTHROPIC_VERSION = '2023-06-01'
export const ANTHROPIC_DEFAULT_MAX_TOKENS = 4096

/**
 * Map Anthropic's `stop_reason` onto the normalized `StopReason`. `end_turn` and
 * `stop_sequence` are both clean stops; unrecognized/missing values become `other`.
 */
export function mapAnthropicStopReason(reason: unknown): StopReason {
  switch (reason) {
    case 'end_turn':
    case 'stop_sequence':
      return 'stop'
    case 'max_tokens':
      return 'length'
    case 'tool_use':
      return 'tool_call'
    default:
      return 'other'
  }
}

interface ResolvedAnthropicConfig {
  apiKey: string
  baseUrl: string
  model: string
}

function resolveConfig(config: ProviderConfig): ResolvedAnthropicConfig {
  const apiKey = config.apiKey?.trim()
  if (!apiKey) {
    throw new ProviderError('auth', 'Anthropic requires an API key')
  }
  return {
    apiKey,
    baseUrl: (config.baseUrl?.trim() || ANTHROPIC_BASE_URL).replace(/\/+$/, ''),
    model: config.model?.trim() || ANTHROPIC_DEFAULT_MODEL,
  }
}

/** Split normalized messages into Anthropic's top-level `system` + `messages`. */
export function splitAnthropicMessages(messages: ChatMessage[]): {
  system?: string
  messages: Array<{ role: 'user' | 'assistant'; content: string }>
} {
  const systemParts: string[] = []
  const rest: Array<{ role: 'user' | 'assistant'; content: string }> = []
  for (const message of messages) {
    if (message.role === 'system') {
      systemParts.push(message.content)
    } else {
      rest.push({ role: message.role, content: message.content })
    }
  }
  return {
    system: systemParts.length > 0 ? systemParts.join('\n\n') : undefined,
    messages: rest,
  }
}

async function* streamAnthropic(
  resolved: ResolvedAnthropicConfig,
  req: ChatRequest,
  signal: AbortSignal,
): AsyncGenerator<StreamDelta> {
  if (signal.aborted) return

  const url = `${resolved.baseUrl}/messages`
  const { system, messages } = splitAnthropicMessages(req.messages)
  const body: Record<string, unknown> = {
    model: resolved.model,
    max_tokens: req.maxTokens ?? ANTHROPIC_DEFAULT_MAX_TOKENS,
    messages,
    stream: true,
  }
  if (system !== undefined) body['system'] = system
  if (req.temperature !== undefined) body['temperature'] = req.temperature

  const frames = await openEventStream(
    url,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': resolved.apiKey,
        'anthropic-version': ANTHROPIC_VERSION,
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify(body),
    },
    { signal },
  )

  // `message_delta` carries the stop reason; `message_stop` ends the stream.
  let stopReason: StopReason | undefined

  for await (const frame of frames) {
    if (signal.aborted) return
    let parsed: {
      type?: string
      delta?: { text?: unknown; stop_reason?: unknown }
      error?: { message?: unknown }
    }
    try {
      parsed = JSON.parse(frame) as typeof parsed
    } catch {
      continue // Tolerate an incomplete or non-JSON frame.
    }

    if (parsed?.type === 'content_block_delta') {
      const text = parsed.delta?.text
      if (typeof text === 'string' && text.length > 0) yield { text }
      continue
    }
    if (parsed?.type === 'message_delta') {
      if (typeof parsed.delta?.stop_reason === 'string') {
        stopReason = mapAnthropicStopReason(parsed.delta.stop_reason)
      }
      continue
    }
    if (parsed?.type === 'message_stop') {
      yield { text: '', done: true, stopReason: stopReason ?? 'other' }
      return
    }
    if (parsed?.type === 'error') {
      const message =
        typeof parsed.error?.message === 'string' ? parsed.error.message : 'Anthropic stream error'
      throw new ProviderError('provider', message, { detail: sanitizeDetail(message) })
    }
  }
}

/** The `anthropic` registry entry. */
export const anthropicProvider: LLMProvider = {
  id: 'anthropic',
  label: 'Anthropic',
  defaultModel: ANTHROPIC_DEFAULT_MODEL,
  defaultBaseUrl: ANTHROPIC_BASE_URL,
  requiresApiKey: true,
  stream(req, config, signal) {
    const resolved = resolveConfig(config)
    return streamAnthropic(resolved, req, signal)
  },
}
