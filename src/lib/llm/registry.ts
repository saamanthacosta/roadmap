/**
 * Provider registry — the single indirection point.
 *
 * Chat code resolves an adapter by id and calls the shared `stream(...)`
 * interface; it never branches on vendor. Adding a fourth provider is one
 * adapter file plus one entry in `providerRegistry`.
 */
import { anthropicProvider } from './anthropic'
import { openAIProvider } from './openai'
import { openAICompatibleProvider } from './openai-compatible'
import { ProviderError, type LLMProvider } from './types'

export const providerRegistry: Readonly<Record<string, LLMProvider>> = Object.freeze({
  [openAIProvider.id]: openAIProvider,
  [anthropicProvider.id]: anthropicProvider,
  [openAICompatibleProvider.id]: openAICompatibleProvider,
})

/** All registered adapters, in registration order. */
export function listProviders(): LLMProvider[] {
  return Object.values(providerRegistry)
}

/** Registered provider ids. */
export function providerIds(): string[] {
  return Object.keys(providerRegistry)
}

/**
 * Resolve an adapter by id. Fails fast with a typed `ProviderError` for an
 * unknown id — never a raw `fetch` rejection or a thrown `TypeError`.
 */
export function getProvider(id: string): LLMProvider {
  const provider = providerRegistry[id]
  if (!provider) {
    throw new ProviderError(
      'bad_request',
      `Unknown LLM provider "${id}". Known providers: ${providerIds().join(', ')}`,
    )
  }
  return provider
}
