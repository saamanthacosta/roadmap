import { describe, expect, it } from 'vitest'
import { reconcileSettingsDraft } from '@/utils/settings/draft'
import type { LlmSettings } from '@/services/settings/llm-settings'

/** Persisted settings the draft started from. */
function saved(overrides: Partial<LlmSettings> = {}): LlmSettings {
  return {
    providerId: 'openai',
    apiKey: 'sk-saved-1234',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    ...overrides,
  }
}

describe('reconcileSettingsDraft', () => {
  it('adopts the new settings wholesale when the draft is clean', () => {
    const previous = saved()
    const next = saved({
      providerId: 'anthropic',
      apiKey: 'sk-ant-new',
      baseUrl: 'https://api.anthropic.com/v1',
      model: 'claude-sonnet-4',
    })

    expect(reconcileSettingsDraft(previous, previous, next)).toEqual(next)
  })

  it('keeps every edited field when the whole draft is dirty', () => {
    const previous = saved()
    const draft = saved({
      apiKey: 'sk-typed-by-user',
      baseUrl: 'https://my-proxy/v1',
      model: 'gpt-4o',
    })
    const next = saved({ apiKey: '', baseUrl: 'https://other/v1', model: 'gpt-4.1' })

    expect(reconcileSettingsDraft(draft, previous, next)).toEqual(draft)
  })

  it('keeps edited fields and adopts untouched ones', () => {
    const previous = saved()
    const draft = saved({ model: 'gpt-4o' })
    const next = saved({ apiKey: '', baseUrl: 'https://other-proxy/v1' })

    const result = reconcileSettingsDraft(draft, previous, next)

    expect(result.model).toBe('gpt-4o')
    expect(result.apiKey).toBe('')
    expect(result.baseUrl).toBe('https://other-proxy/v1')
  })

  it('Clear key adopts the persisted key removal but keeps a dirty model', () => {
    const previous = saved()
    const draft = saved({ model: 'gpt-4o' })
    // Clear key persists from the saved object: only the key changes.
    const next = saved({ apiKey: '' })

    const result = reconcileSettingsDraft(draft, previous, next)

    expect(result).toEqual({ ...draft, apiKey: '' })
  })

  it('adopts an external provider switch while clean', () => {
    const previous = saved()
    const next = saved({
      providerId: 'anthropic',
      apiKey: '',
      baseUrl: 'https://api.anthropic.com/v1',
      model: 'claude-sonnet-4',
    })

    expect(reconcileSettingsDraft(previous, previous, next)).toEqual(next)
  })

  it('keeps the draft provider and fields on an external provider switch while dirty', () => {
    const previous = saved()
    const draft = saved({ model: 'gpt-4o' })
    const next = saved({
      providerId: 'anthropic',
      apiKey: '',
      baseUrl: 'https://api.anthropic.com/v1',
      model: 'claude-sonnet-4',
    })

    expect(reconcileSettingsDraft(draft, previous, next)).toEqual(draft)
  })

  it('keeps the whole draft on an in-panel provider switch', () => {
    const previous = saved()
    // The panel reset the draft to the new provider's defaults.
    const draft: LlmSettings = {
      providerId: 'openai-compatible',
      apiKey: '',
      baseUrl: 'http://localhost:11434/v1',
      model: 'llama3.1',
    }
    const next = saved({ apiKey: '' })

    expect(reconcileSettingsDraft(draft, previous, next)).toEqual(draft)
  })
})
