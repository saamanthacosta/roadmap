import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getProvider } from '@/services/llm/registry'
import {
  LLM_SETTINGS_STORAGE_KEY,
  LLM_SETTINGS_VERSION,
  clearKey,
  defaultSettings,
  isConfigured,
  isStorageAvailable,
  loadSettings,
  maskKey,
  saveSettings,
  subscribeToSettingsStorage,
  type SettingsStorageTarget,
} from '@/services/settings/llm-settings'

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

/** Fake event target that records `storage` listeners for the node environment. */
interface FakeStorageTarget extends SettingsStorageTarget {
  dispatch: (key: string | null) => void
  listenerCount: () => number
}

function createStorageTarget(): FakeStorageTarget {
  const listeners = new Set<EventListener>()
  return {
    addEventListener: (type, listener) => {
      if (type === 'storage') listeners.add(listener)
    },
    removeEventListener: (type, listener) => {
      listeners.delete(listener)
    },
    dispatch: (key) => {
      for (const listener of listeners) listener({ key } as StorageEvent)
    },
    listenerCount: () => listeners.size,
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

  it('round-trips every field through save and reload', () => {
    const baseUrl = getProvider('openai').defaultBaseUrl
    const result = saveSettings({
      providerId: 'openai',
      apiKey: 'sk-test-1234',
      baseUrl,
      model: 'gpt-4o',
    })

    expect(result.persisted).toBe(true)
    expect(result.settings.apiKey).toBe('sk-test-1234')
    expect(loadSettings()).toEqual(result.settings)
    expect(loadSettings()).toMatchObject({
      providerId: 'openai',
      apiKey: 'sk-test-1234',
      baseUrl,
      model: 'gpt-4o',
    })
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

  it('round-trips a cleared key through save and load', () => {
    const first = saveSettings({
      providerId: 'openai',
      apiKey: 'sk-rotate-me',
      baseUrl: getProvider('openai').defaultBaseUrl,
      model: 'gpt-4o-mini',
    })
    expect(first.persisted).toBe(true)

    const cleared = saveSettings(clearKey(first.settings))
    expect(cleared.persisted).toBe(true)
    expect(loadSettings().apiKey).toBe('')
    expect(isConfigured(loadSettings())).toBe(false)
  })

  it('loads a legacy v1 payload unchanged', () => {
    const baseUrl = 'https://proxy.example.com/anthropic/v1'
    writeRaw({
      version: LLM_SETTINGS_VERSION,
      providerId: 'anthropic',
      apiKey: 'sk-ant-legacy',
      baseUrl,
      model: 'claude-sonnet-4',
    })

    expect(loadSettings()).toEqual({
      providerId: 'anthropic',
      apiKey: 'sk-ant-legacy',
      baseUrl,
      model: 'claude-sonnet-4',
    })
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

  it('fills missing fields from the provider defaults', () => {
    writeRaw({ version: LLM_SETTINGS_VERSION, providerId: 'openai' })
    const provider = getProvider('openai')
    expect(loadSettings()).toEqual({
      providerId: 'openai',
      apiKey: '',
      baseUrl: provider.defaultBaseUrl,
      model: provider.defaultModel,
    })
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

describe('storage failures', () => {
  it('returns defaults when the read throws', () => {
    const storage = createMemoryStorage()
    storage.getItem = () => {
      throw new Error('blocked')
    }
    vi.stubGlobal('localStorage', storage)

    expect(() => loadSettings()).not.toThrow()
    expect(loadSettings()).toEqual(defaultSettings())
  })

  it('reports persisted:false when the write throws and keeps the value in memory', () => {
    const storage = createMemoryStorage()
    storage.setItem = () => {
      throw new Error('quota exceeded')
    }
    vi.stubGlobal('localStorage', storage)

    const result = saveSettings({
      providerId: 'openai',
      apiKey: 'sk-in-memory-only',
      baseUrl: '',
      model: 'gpt-4o',
    })

    expect(result.persisted).toBe(false)
    expect(result.settings.apiKey).toBe('sk-in-memory-only')
    expect(result.settings.model).toBe('gpt-4o')
    // Nothing reached storage, so a reload falls back to defaults.
    expect(loadSettings()).toEqual(defaultSettings())
  })

  it('works in memory when storage is absent', () => {
    vi.stubGlobal('localStorage', undefined)

    const result = saveSettings({
      providerId: 'openai',
      apiKey: 'sk-no-storage',
      baseUrl: '',
      model: 'gpt-4o',
    })

    expect(result.persisted).toBe(false)
    expect(result.settings.apiKey).toBe('sk-no-storage')
    expect(loadSettings()).toEqual(defaultSettings())
  })

  it('isStorageAvailable probes and cleans up, and detects blocked storage', () => {
    expect(isStorageAvailable()).toBe(true)
    expect(localStorage.length).toBe(0)

    const storage = createMemoryStorage()
    storage.setItem = () => {
      throw new Error('private mode')
    }
    vi.stubGlobal('localStorage', storage)
    expect(isStorageAvailable()).toBe(false)

    vi.stubGlobal('localStorage', undefined)
    expect(isStorageAvailable()).toBe(false)
  })
})

describe('maskKey', () => {
  it('shows only the last four characters', () => {
    const masked = maskKey('sk-super-secret-1234')
    expect(masked.endsWith('1234')).toBe(true)
    expect(masked).not.toContain('sk-super-secret')
    expect(masked).toBe('••••••••1234')
  })

  it('keeps a constant mask length regardless of key length', () => {
    const masked20 = maskKey(`${'a'.repeat(16)}1234`)
    const masked128 = maskKey(`${'a'.repeat(124)}1234`)
    expect(masked20).toBe('••••••••1234')
    expect(masked128).toBe('••••••••1234')
    expect(masked20.length).toBe(masked128.length)
  })

  it('clamps the bullet count at the 4, 5, 8, 9 and 64 character boundaries', () => {
    expect(maskKey('abcd')).toBe('••••abcd')
    expect(maskKey('abcde')).toBe('••••bcde')
    expect(maskKey('abcdefgh')).toBe('••••efgh')
    expect(maskKey('abcdefghi')).toBe('•••••fghi')
    expect(maskKey(`${'a'.repeat(60)}1234`)).toBe('••••••••1234')
  })

  it('handles short, empty and whitespace-only keys', () => {
    expect(maskKey('abc')).toBe('••••abc')
    expect(maskKey('')).toBe('')
    expect(maskKey('   ')).toBe('')
  })

  it('trims whitespace around the key before masking', () => {
    expect(maskKey('  abcd  ')).toBe('••••abcd')
  })
})

describe('subscribeToSettingsStorage', () => {
  it('reloads settings when the settings key changes', () => {
    writeRaw({
      version: LLM_SETTINGS_VERSION,
      providerId: 'openai',
      apiKey: 'sk-from-tab-a',
      baseUrl: getProvider('openai').defaultBaseUrl,
      model: 'gpt-4o',
    })

    const target = createStorageTarget()
    const onChange = vi.fn()
    subscribeToSettingsStorage(target, onChange)

    target.dispatch(LLM_SETTINGS_STORAGE_KEY)

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(loadSettings())
    expect(onChange.mock.calls[0][0].apiKey).toBe('sk-from-tab-a')
  })

  it('ignores unrelated storage keys', () => {
    const target = createStorageTarget()
    const onChange = vi.fn()
    subscribeToSettingsStorage(target, onChange)

    target.dispatch('some.other.key')
    target.dispatch(null)

    expect(onChange).not.toHaveBeenCalled()
  })

  it('unsubscribe removes the listener', () => {
    const target = createStorageTarget()
    const onChange = vi.fn()
    const unsubscribe = subscribeToSettingsStorage(target, onChange)
    expect(target.listenerCount()).toBe(1)

    unsubscribe()
    expect(target.listenerCount()).toBe(0)
    target.dispatch(LLM_SETTINGS_STORAGE_KEY)
    expect(onChange).not.toHaveBeenCalled()
  })
})
