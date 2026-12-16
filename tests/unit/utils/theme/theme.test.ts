import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_THEME_MODE,
  THEME_STORAGE_KEY,
  applyResolvedTheme,
  getSystemThemeQuery,
  loadStoredThemeMode,
  normalizeThemeMode,
  resolveTheme,
  saveThemeMode,
  subscribeToSystemTheme,
  type MediaQueryListLike,
} from '@/utils/theme/theme'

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

/** Fake `MediaQueryList` that can emit a preference change on demand. */
function createMediaQueryList(matches: boolean) {
  const listeners = new Set<(event: { matches: boolean }) => void>()
  const mql: MediaQueryListLike & {
    emit: (next: boolean) => void
    listenerCount: () => number
  } = {
    matches,
    addEventListener: (type, listener) => {
      if (type === 'change') listeners.add(listener)
    },
    removeEventListener: (type, listener) => {
      if (type === 'change') listeners.delete(listener)
    },
    emit: (next) => {
      for (const listener of listeners) listener({ matches: next })
    },
    listenerCount: () => listeners.size,
  }
  return mql
}

afterEach(() => vi.unstubAllGlobals())

describe('normalizeThemeMode', () => {
  it.each([
    ['system', 'system'],
    ['light', 'light'],
    ['dark', 'dark'],
    ['  Dark  ', 'dark'],
    ['LIGHT', 'light'],
  ])('maps %s to %s', (input, expected) => {
    expect(normalizeThemeMode(input)).toBe(expected)
  })

  it.each(['auto', 'darkish', '', '   ', null, undefined, 42, {}])(
    'returns undefined for %s',
    (input) => {
      expect(normalizeThemeMode(input)).toBeUndefined()
    },
  )
})

describe('resolveTheme', () => {
  it.each([
    ['system', true, 'dark'],
    ['system', false, 'light'],
    ['dark', false, 'dark'],
    ['dark', true, 'dark'],
    ['light', true, 'light'],
    ['light', false, 'light'],
  ] as const)('resolves %s with systemDark=%s to %s', (mode, systemDark, expected) => {
    expect(resolveTheme(mode, systemDark)).toBe(expected)
  })

  it('defaults to system', () => {
    expect(DEFAULT_THEME_MODE).toBe('system')
  })
})

describe('theme persistence', () => {
  it('round-trips an explicit mode through localStorage', () => {
    vi.stubGlobal('localStorage', createMemoryStorage())

    expect(saveThemeMode('dark')).toBe(true)
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    expect(loadStoredThemeMode()).toBe('dark')
  })

  it('ignores a corrupt or legacy stored value', () => {
    const storage = createMemoryStorage()
    storage.setItem(THEME_STORAGE_KEY, 'auto')
    vi.stubGlobal('localStorage', storage)

    expect(loadStoredThemeMode()).toBeUndefined()
  })

  it('returns false/undefined when storage is absent', () => {
    vi.stubGlobal('localStorage', undefined)

    expect(saveThemeMode('light')).toBe(false)
    expect(loadStoredThemeMode()).toBeUndefined()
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

    expect(saveThemeMode('system')).toBe(false)
    expect(loadStoredThemeMode()).toBeUndefined()
  })
})

describe('getSystemThemeQuery', () => {
  it('returns undefined without matchMedia', () => {
    vi.stubGlobal('window', undefined)

    expect(getSystemThemeQuery()).toBeUndefined()
  })

  it('returns undefined when matchMedia throws', () => {
    vi.stubGlobal('window', {
      matchMedia: () => {
        throw new Error('blocked')
      },
    })

    expect(getSystemThemeQuery()).toBeUndefined()
  })

  it('queries the dark preference', () => {
    const query = createMediaQueryList(true)
    const matchMedia = vi.fn(() => query)
    vi.stubGlobal('window', { matchMedia })

    expect(getSystemThemeQuery()).toBe(query)
    expect(matchMedia).toHaveBeenCalledWith('(prefers-color-scheme: dark)')
  })
})

describe('subscribeToSystemTheme', () => {
  it('reports live OS changes through addEventListener', () => {
    const query = createMediaQueryList(false)
    const onChange = vi.fn()

    const unsubscribe = subscribeToSystemTheme(query, onChange)
    query.emit(true)

    expect(onChange).toHaveBeenLastCalledWith(true)
    expect(query.listenerCount()).toBe(1)

    unsubscribe()
    expect(query.listenerCount()).toBe(0)
  })

  it('falls back to the legacy addListener API', () => {
    const listeners = new Set<(event: { matches: boolean }) => void>()
    const legacy: MediaQueryListLike = {
      matches: false,
      addListener: (listener) => listeners.add(listener),
      removeListener: (listener) => listeners.delete(listener),
    }
    const onChange = vi.fn()

    const unsubscribe = subscribeToSystemTheme(legacy, onChange)
    for (const listener of listeners) listener({ matches: true })
    expect(onChange).toHaveBeenLastCalledWith(true)

    unsubscribe()
    expect(listeners.size).toBe(0)
  })

  it('is a no-op without a MediaQueryList', () => {
    const onChange = vi.fn()
    const unsubscribe = subscribeToSystemTheme(null, onChange)

    expect(() => unsubscribe()).not.toThrow()
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('applyResolvedTheme', () => {
  function stubDocument() {
    const documentElement = {
      classList: {
        toggle: vi.fn(),
      },
      style: { colorScheme: '' },
    }
    vi.stubGlobal('document', { documentElement })
    return documentElement
  }

  it('toggles the dark class and color-scheme on', () => {
    const root = stubDocument()

    applyResolvedTheme('dark')

    expect(root.classList.toggle).toHaveBeenCalledWith('dark', true)
    expect(root.style.colorScheme).toBe('dark')
  })

  it('removes the class and forces a light color-scheme', () => {
    const root = stubDocument()

    applyResolvedTheme('light')

    expect(root.classList.toggle).toHaveBeenCalledWith('dark', false)
    expect(root.style.colorScheme).toBe('light')
  })
})
