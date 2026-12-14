/**
 * Browser API stubs for the jsdom lane.
 *
 * jsdom ships no `requestAnimationFrame`, no object URLs and no native dialog
 * methods; its `matchMedia` is also inert. Each test installs deterministic
 * stand-ins and `src/test/setup.ts` restores the previous values afterwards.
 *
 * The theme stub is deliberately controllable: `setSystemDark(true)` flips
 * `matchMedia('(prefers-color-scheme: dark)').matches` and notifies existing
 * listeners, which is how `useTheme()` follows the OS preference.
 */

const DARK_QUERY = '(prefers-color-scheme: dark)'

type ThemeListener = (event: { matches: boolean }) => void

let systemDark = false
const themeListeners = new Set<ThemeListener>()

let originalMatchMedia: typeof window.matchMedia | undefined
let originalRequestAnimationFrame: typeof window.requestAnimationFrame | undefined
let originalCancelAnimationFrame: typeof window.cancelAnimationFrame | undefined
let originalCreateObjectURL: typeof URL.createObjectURL | undefined
let originalRevokeObjectURL: typeof URL.revokeObjectURL | undefined
let captured = false

/** Select the simulated OS colour preference for the current test. */
export function setSystemDark(value: boolean): void {
  if (systemDark === value) return
  systemDark = value
  for (const listener of themeListeners) listener({ matches: value })
}

/** Install every missing browser API. Safe to call once per test. */
export function installBrowserStubs(): void {
  if (!captured) {
    originalMatchMedia = window.matchMedia
    originalRequestAnimationFrame = window.requestAnimationFrame
    originalCancelAnimationFrame = window.cancelAnimationFrame
    originalCreateObjectURL = URL.createObjectURL
    originalRevokeObjectURL = URL.revokeObjectURL
    captured = true
  }

  systemDark = false
  themeListeners.clear()

  window.matchMedia = ((query: string) => {
    const listeners = new Set<ThemeListener>()
    const matches = () => query === DARK_QUERY && systemDark
    const mql = {
      media: query,
      get matches() {
        return matches()
      },
      onchange: null,
      addEventListener: (type: string, listener: ThemeListener) => {
        if (type === 'change') listeners.add(listener)
      },
      removeEventListener: (type: string, listener: ThemeListener) => {
        if (type === 'change') listeners.delete(listener)
      },
      addListener: (listener: ThemeListener) => listeners.add(listener),
      removeListener: (listener: ThemeListener) => listeners.delete(listener),
      dispatchEvent: () => true,
    }

    // Bridge this instance's listeners to the global preference signal.
    const bridge: ThemeListener = (event) => {
      for (const listener of listeners) listener(event)
    }
    themeListeners.add(bridge)
    const removeBridge = mql.removeEventListener
    mql.removeEventListener = (type, listener) => {
      removeBridge(type, listener)
      if (listeners.size === 0) themeListeners.delete(bridge)
    }

    return mql as unknown as MediaQueryList
  }) as typeof window.matchMedia

  window.requestAnimationFrame = ((callback: FrameRequestCallback) =>
    setTimeout(() => callback(Date.now()), 0)) as unknown as typeof window.requestAnimationFrame
  window.cancelAnimationFrame = ((handle: number) =>
    clearTimeout(handle as unknown as ReturnType<typeof setTimeout>)) as typeof window.cancelAnimationFrame

  URL.createObjectURL = (() => 'blob:roadmap-test') as typeof URL.createObjectURL
  URL.revokeObjectURL = (() => {}) as typeof URL.revokeObjectURL

  installDialogPolyfill()
}

/** Restore the APIs captured before the first install. */
export function restoreBrowserStubs(): void {
  themeListeners.clear()
  systemDark = false

  if (!captured) return
  window.matchMedia = originalMatchMedia as typeof window.matchMedia
  window.requestAnimationFrame = originalRequestAnimationFrame as typeof window.requestAnimationFrame
  window.cancelAnimationFrame = originalCancelAnimationFrame as typeof window.cancelAnimationFrame
  URL.createObjectURL = originalCreateObjectURL as typeof URL.createObjectURL
  URL.revokeObjectURL = originalRevokeObjectURL as typeof URL.revokeObjectURL
}

/**
 * jsdom implements `<dialog>` as an element but not its modal methods. The
 * fallback mirrors the observable contract components rely on: `open`, `close`
 * and a `close` event.
 */
function installDialogPolyfill(): void {
  const proto = window.HTMLDialogElement?.prototype
  if (!proto) return

  const dialogProto = proto as unknown as {
    showModal?: () => void
    show?: () => void
    close?: (returnValue?: string) => void
  }

  if (typeof dialogProto.showModal !== 'function') {
    dialogProto.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '')
      this.open = true
    }
  }

  if (typeof dialogProto.show !== 'function') {
    dialogProto.show = function show(this: HTMLDialogElement) {
      this.setAttribute('open', '')
      this.open = true
    }
  }

  if (typeof dialogProto.close !== 'function') {
    dialogProto.close = function close(this: HTMLDialogElement, returnValue?: string) {
      this.open = false
      this.removeAttribute('open')
      if (returnValue !== undefined) this.returnValue = returnValue
      this.dispatchEvent(new window.Event('close'))
    }
  }
}
