import { describe, expect, it } from 'vitest'
import { getProvider, listProviders, providerIds, providerRegistry } from '@/services/llm/registry'
import { ProviderError } from '@/services/llm/types'

describe('provider registry', () => {
  it('registers the three launch adapters', () => {
    expect(providerIds().sort()).toEqual(['anthropic', 'openai', 'openai-compatible'])
    expect(listProviders()).toHaveLength(3)
  })

  it('resolves a provider by id', () => {
    const provider = getProvider('openai')
    expect(provider.id).toBe('openai')
    expect(provider).toBe(providerRegistry['openai'])
  })

  it('carries metadata defaults on every provider', () => {
    for (const provider of listProviders()) {
      expect(provider.label.length).toBeGreaterThan(0)
      expect(provider.defaultModel.length).toBeGreaterThan(0)
      expect(provider.defaultBaseUrl).toMatch(/^https?:\/\//)
    }
  })

  it('marks key requirements per provider', () => {
    expect(getProvider('openai').requiresApiKey).toBe(true)
    expect(getProvider('anthropic').requiresApiKey).toBe(true)
    expect(getProvider('openai-compatible').requiresApiKey).toBe(false)
  })

  it('fails fast with a typed ProviderError for an unknown id', () => {
    let thrown: unknown
    try {
      getProvider('nope')
    } catch (err) {
      thrown = err
    }
    expect(thrown).toBeInstanceOf(ProviderError)
    expect((thrown as ProviderError).code).toBe('bad_request')
  })
})
