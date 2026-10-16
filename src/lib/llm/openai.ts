/**
 * OpenAI adapter — a preset over the shared OpenAI-schema core.
 *
 * It pins the official endpoint and requires an API key; the request shape,
 * SSE parsing and error mapping are identical to the OpenAI-compatible adapter.
 */
import { createOpenAICompatibleProvider } from './openai-compatible'
import type { LLMProvider } from './types'

export const OPENAI_BASE_URL = 'https://api.openai.com/v1'
export const OPENAI_DEFAULT_MODEL = 'gpt-4o-mini'

/** The `openai` registry entry. */
export const openAIProvider: LLMProvider = createOpenAICompatibleProvider({
  id: 'openai',
  label: 'OpenAI',
  defaultModel: OPENAI_DEFAULT_MODEL,
  defaultBaseUrl: OPENAI_BASE_URL,
  requiresApiKey: true,
})
