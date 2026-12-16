import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  LOCALE_FLAGS,
  LOCALE_STORAGE_KEY,
  SUPPORTED_LOCALES,
  detectLocale,
  loadStoredLocale,
  normalizeLocale,
  resolveInitialLocale,
  saveLocale,
} from '@/i18n/locale'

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

afterEach(() => vi.unstubAllGlobals())

describe('normalizeLocale', () => {
  it.each([
    ['pt-BR', 'pt-BR'],
    ['pt', 'pt-BR'],
    ['pt-PT', 'pt-BR'],
    ['PT-br', 'pt-BR'],
    ['en-US', 'en-US'],
    ['en', 'en-US'],
    ['en-GB', 'en-US'],
    ['EN-us', 'en-US'],
    ['  pt-BR  ', 'pt-BR'],
  ])('maps %s to %s', (input, expected) => {
    expect(normalizeLocale(input)).toBe(expected)
  })

  it.each(['fr-FR', 'de-DE', 'es-ES', '', '   ', null, undefined, 42])(
    'returns undefined for %s',
    (input) => {
      expect(normalizeLocale(input)).toBeUndefined()
    },
  )
})

describe('detectLocale', () => {
  it('uses the first supported entry from navigator.languages', () => {
    expect(detectLocale({ languages: ['pt-BR', 'en-US'] })).toBe('pt-BR')
    expect(detectLocale({ languages: ['fr-FR', 'pt-PT', 'en-US'] })).toBe('pt-BR')
    expect(detectLocale({ languages: ['en-GB'] })).toBe('en-US')
  })

  it('falls back to navigator.language when the list is empty', () => {
    expect(detectLocale({ languages: [], language: 'pt-BR' })).toBe('pt-BR')
    expect(detectLocale({ language: 'en-GB' })).toBe('en-US')
  })

  it('falls back to EN-US for unsupported languages', () => {
    expect(detectLocale({ languages: ['fr-FR', 'de-DE'], language: 'fr-FR' })).toBe('en-US')
    expect(detectLocale({ languages: [] })).toBe('en-US')
  })

  it('returns EN-US without a navigator, without crashing', () => {
    expect(detectLocale(null)).toBe('en-US')
    vi.stubGlobal('navigator', undefined)
    expect(detectLocale()).toBe('en-US')
  })
})

describe('locale persistence', () => {
  it('round-trips an explicit choice through localStorage', () => {
    vi.stubGlobal('localStorage', createMemoryStorage())

    expect(saveLocale('pt-BR')).toBe(true)
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('pt-BR')
    expect(loadStoredLocale()).toBe('pt-BR')
  })

  it('ignores a corrupt stored value', () => {
    const storage = createMemoryStorage()
    storage.setItem(LOCALE_STORAGE_KEY, 'fr-FR')
    vi.stubGlobal('localStorage', storage)

    expect(loadStoredLocale()).toBeUndefined()
  })

  it('returns false/undefined when storage is absent', () => {
    vi.stubGlobal('localStorage', undefined)

    expect(saveLocale('en-US')).toBe(false)
    expect(loadStoredLocale()).toBeUndefined()
  })

  it('survives storage operations that throw', () => {
    const throwing = {
      ...createMemoryStorage(),
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    } as Storage
    vi.stubGlobal('localStorage', throwing)

    expect(saveLocale('pt-BR')).toBe(false)
    expect(loadStoredLocale()).toBeUndefined()
  })
})

describe('locale flags', () => {
  it('defines the exact emoji for each locale', () => {
    expect(LOCALE_FLAGS).toEqual({ 'pt-BR': '🇧🇷', 'en-US': '🇺🇸' })
  })

  it('provides a non-empty flag for every supported locale', () => {
    for (const locale of SUPPORTED_LOCALES) {
      expect(LOCALE_FLAGS[locale]).toBeTruthy()
    }
  })
})

describe('resolveInitialLocale', () => {
  it('prefers a stored choice over browser detection', () => {
    const storage = createMemoryStorage()
    storage.setItem(LOCALE_STORAGE_KEY, 'en-US')
    vi.stubGlobal('localStorage', storage)
    vi.stubGlobal('navigator', { languages: ['pt-BR'] })

    expect(resolveInitialLocale()).toBe('en-US')
  })

  it('uses browser detection when storage is empty or corrupt', () => {
    const storage = createMemoryStorage()
    storage.setItem(LOCALE_STORAGE_KEY, 'nope')
    vi.stubGlobal('localStorage', storage)
    vi.stubGlobal('navigator', { languages: ['pt-PT'] })

    expect(resolveInitialLocale()).toBe('pt-BR')
  })

  it('falls back to EN-US when storage and navigator are missing', () => {
    vi.stubGlobal('localStorage', undefined)
    vi.stubGlobal('navigator', undefined)

    expect(resolveInitialLocale()).toBe('en-US')
  })
})
