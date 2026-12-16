/**
 * Browser API stubs for the jsdom lane.
 *
 * jsdom ships no `requestAnimationFrame`, no object URLs and no native dialog
 * methods; its `matchMedia` is also inert. Each test installs deterministic
 * stand-ins and `tests/unit/setup.ts` restores the previous values afterwards.
 *
 * The media-query stub is deliberately controllable:
 * - `setSystemDark(true)` flips `matchMedia('(prefers-color-scheme: dark)')`;
 * - `setViewportWidth(px)` drives `(max-width: …px)` / `(min-width: …px)`
 *   queries and notifies subscribers, which is how `BaseDialog` is tested
 *   across its responsive breakpoint while open.
 */

const DARK_QUERY = '(prefers-color-scheme: dark)'

type MediaListener = (event: { matches: boolean }) => void

interface StubMediaQuery {
  query: string
  listeners: Set<MediaListener>
  lastMatches: boolean
  evaluate: () => boolean
}

let systemDark = false
let viewportWidth = 1024
const mediaQueries = new Set<StubMediaQuery>()

let originalMatchMedia: typeof window.matchMedia | undefined
let originalRequestAnimationFrame: typeof window.requestAnimationFrame | undefined
let originalCancelAnimationFrame: typeof window.cancelAnimationFrame | undefined
let originalCreateObjectURL: typeof URL.createObjectURL | undefined
let originalRevokeObjectURL: typeof URL.revokeObjectURL | undefined
let originalInnerWidth: number | undefined
let captured = false

function evaluateQuery(query: string): boolean {
  if (query === DARK_QUERY) return systemDark
  const maxWidth = query.match(/\(max-width:\s*([\d.]+)px\)/i)
  if (maxWidth) return viewportWidth <= Number(maxWidth[1])
  const minWidth = query.match(/\(min-width:\s*([\d.]+)px\)/i)
  if (minWidth) return viewportWidth >= Number(minWidth[1])
  return false
}

function notifyMediaQueries(): void {
  for (const record of [...mediaQueries]) {
    const next = record.evaluate()
    if (next === record.lastMatches) continue
    record.lastMatches = next
    for (const listener of [...record.listeners]) listener({ matches: next })
  }
}

/** Select the simulated OS colour preference for the current test. */
export function setSystemDark(value: boolean): void {
  if (systemDark === value) return
  systemDark = value
  notifyMediaQueries()
}

/** Drive width-based media queries (and `window.innerWidth`) for this test. */
export function setViewportWidth(width: number): void {
  if (viewportWidth === width) return
  viewportWidth = width
  try {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: width,
    })
  } catch {
    // jsdom may refuse to redefine innerWidth in some environments.
  }
  notifyMediaQueries()
  window.dispatchEvent(new window.Event('resize'))
}

/** Install every missing browser API. Safe to call once per test. */
export function installBrowserStubs(): void {
  if (!captured) {
    originalMatchMedia = window.matchMedia
    originalRequestAnimationFrame = window.requestAnimationFrame
    originalCancelAnimationFrame = window.cancelAnimationFrame
    originalCreateObjectURL = URL.createObjectURL
    originalRevokeObjectURL = URL.revokeObjectURL
    originalInnerWidth = window.innerWidth
    captured = true
  }

  systemDark = false
  viewportWidth = 1024
  mediaQueries.clear()

  window.matchMedia = ((query: string) => {
    const listeners = new Set<MediaListener>()
    const record: StubMediaQuery = {
      query,
      listeners,
      lastMatches: evaluateQuery(query),
      evaluate: () => evaluateQuery(query),
    }

    const add = (listener: MediaListener) => {
      listeners.add(listener)
      record.lastMatches = record.evaluate()
      mediaQueries.add(record)
    }
    const remove = (listener: MediaListener) => {
      listeners.delete(listener)
      if (listeners.size === 0) mediaQueries.delete(record)
    }

    const mql = {
      media: query,
      get matches() {
        return evaluateQuery(query)
      },
      onchange: null,
      addEventListener: (type: string, listener: MediaListener) => {
        if (type === 'change') add(listener)
      },
      removeEventListener: (type: string, listener: MediaListener) => {
        if (type === 'change') remove(listener)
      },
      addListener: (listener: MediaListener) => add(listener),
      removeListener: (listener: MediaListener) => remove(listener),
      dispatchEvent: () => true,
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
  mediaQueries.clear()
  systemDark = false
  viewportWidth = 1024

  if (!captured) return
  window.matchMedia = originalMatchMedia as typeof window.matchMedia
  window.requestAnimationFrame = originalRequestAnimationFrame as typeof window.requestAnimationFrame
  window.cancelAnimationFrame = originalCancelAnimationFrame as typeof window.cancelAnimationFrame
  URL.createObjectURL = originalCreateObjectURL as typeof URL.createObjectURL
  URL.revokeObjectURL = originalRevokeObjectURL as typeof URL.revokeObjectURL
  if (originalInnerWidth !== undefined) {
    try {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: originalInnerWidth,
      })
    } catch {
      // Ignore environments that expose innerWidth read-only.
    }
  }
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

const previousFocus = new WeakMap<HTMLDialogElement, HTMLElement | null>()

/**
 * jsdom implements `<dialog>` as an element but not its modal methods. The
 * fallback mirrors the observable contract components rely on: `open`, `close`,
 * a `close` event and focus restoration to the element that opened the dialog.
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
      const active = document.activeElement
      previousFocus.set(this, active instanceof HTMLElement ? active : null)
      this.setAttribute('open', '')
      this.open = true
      const autofocus = this.querySelector<HTMLElement>('[autofocus]')
      const firstFocusable = this.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)
      const target = autofocus ?? firstFocusable
      if (target && typeof target.focus === 'function') target.focus()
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
      const wasOpen = this.open || this.hasAttribute('open')
      if (!wasOpen) return
      this.open = false
      this.removeAttribute('open')
      if (returnValue !== undefined) this.returnValue = returnValue
      const previous = previousFocus.get(this)
      previousFocus.delete(this)
      if (previous && previous.isConnected && typeof previous.focus === 'function') {
        previous.focus()
      }
      this.dispatchEvent(new window.Event('close'))
    }
  }
}
