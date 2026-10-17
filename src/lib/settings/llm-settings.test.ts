import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getProvider } from '../llm/registry'
import {
  LLM_SETTINGS_STORAGE_KEY,
  LLM_SETTINGS_VERSION,
  clearKey,
  defaultSettings,
  isConfigured,
  loadSettings,
  saveSettings,
} from './llm-settings'

/** Minimal in-memory `localStorage` for the node test environment. */
function createMemoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (key: string) => (map.has(key) ? (map.get(key) as string) : null),
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key)
    },
    setItem: (key: string, value: string) => {
      map.set(key, String(value))
    },
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', createMemoryStorage())
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Write a raw payload straight to the versioned key, bypassing `saveSettings`. */
function writeRaw(payload: unknown): void {
  localStorage.setItem(
    LLM_SETTINGS_STORAGE_KEY,
    typeof payload === 'string' ? payload : JSON.stringify(payload),
  )
}

describe('llm settings store', () => {
  it('defaults to a registered provider with no key', () => {
    const settings = defaultSettings()
    expect(settings.providerId).toBe(getProvider(settings.providerId).id)
    expect(settings.apiKey).toBe('')
    expect(settings.model.length).toBeGreaterThan(0)
  })

  it('round-trips settings through save and reload', () => {
    const saved = saveSettings({
      providerId: 'openai',
      apiKey: 'sk-test-1234',
      baseUrl: getProvider('openai').defaultBaseUrl,
      model: 'gpt-4o',
    })

    expect(saved.apiKey).toBe('sk-test-1234')
    expect(loadSettings()).toEqual(saved)
    expect(loadSettings().model).toBe('gpt-4o')
  })

  it('persists the version alongside the payload', () => {
    saveSettings({
      providerId: 'openai-compatible',
      apiKey: '',
      baseUrl: 'http://localhost:11434/v1',
      model: 'llama3.1',
    })

    const raw = JSON.parse(localStorage.getItem(LLM_SETTINGS_STORAGE_KEY) as string)
    expect(raw.version).toBe(LLM_SETTINGS_VERSION)
    expect(raw.baseUrl).toBe('http://localhost:11434/v1')
  })

  it('falls back to defaults for corrupt JSON', () => {
    writeRaw('{ this is not json')
    expect(loadSettings()).toEqual(defaultSettings())
  })

  it('falls back to defaults for an unknown version', () => {
    writeRaw({ version: 999, providerId: 'openai', apiKey: 'sk-old' })
    expect(loadSettings()).toEqual(defaultSettings())
  })

  it('falls back to a valid provider for an unknown stored provider id', () => {
    writeRaw({ version: LLM_SETTINGS_VERSION, providerId: 'does-not-exist', apiKey: 'sk-x' })
    const settings = loadSettings()
    expect(() => getProvider(settings.providerId)).not.toThrow()
    expect(settings.model.length).toBeGreaterThan(0)
  })

  it('keeps the OpenAI-compatible base URL across a reload', () => {
    const baseUrl = getProvider('openai-compatible').defaultBaseUrl
    saveSettings({
      providerId: 'openai-compatible',
      apiKey: '',
      baseUrl,
      model: getProvider('openai-compatible').defaultModel,
    })

    const reloaded = loadSettings()
    expect(reloaded.providerId).toBe('openai-compatible')
    expect(reloaded.baseUrl).toBe(baseUrl)
  })

  it('clearKey empties the key', () => {
    const settings = { providerId: 'openai', apiKey: 'sk-secret', baseUrl: '', model: '' }
    expect(clearKey(settings).apiKey).toBe('')
    expect(clearKey(settings).providerId).toBe('openai')
  })

  it('isConfigured respects requiresApiKey', () => {
    const keyless = { providerId: 'openai-compatible', apiKey: '', baseUrl: '', model: '' }
    expect(isConfigured(keyless)).toBe(true)

    const openai = { providerId: 'openai', apiKey: '', baseUrl: '', model: '' }
    expect(isConfigured(openai)).toBe(false)
    expect(isConfigured({ ...openai, apiKey: 'sk-live' })).toBe(true)

    const anthropic = { providerId: 'anthropic', apiKey: '   ', baseUrl: '', model: '' }
    expect(isConfigured(anthropic)).toBe(false)
  })

  it('never logs the API key while saving', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    saveSettings({ providerId: 'openai', apiKey: 'sk-super-secret', baseUrl: '', model: '' })

    const printed = [...log.mock.calls, ...err.mock.calls].flat().join(' ')
    expect(printed).not.toContain('sk-super-secret')
  })
})
