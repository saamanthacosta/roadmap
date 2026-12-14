/**
 * Shared Testing Library setup for the jsdom lane.
 *
 * Every component suite gets the same deterministic starting point: jest-dom
 * matchers, a clean `localStorage`, restored mocks and the browser API stubs
 * from `browser-stubs.ts`. Tests do not enable Vitest globals, so cleanup is
 * explicit rather than implicit.
 */
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import { installBrowserStubs, restoreBrowserStubs } from './browser-stubs'

beforeEach(() => {
  localStorage.clear()
  installBrowserStubs()
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  restoreBrowserStubs()

  document.documentElement.classList.remove('dark')
  document.documentElement.removeAttribute('lang')
  document.documentElement.style.colorScheme = ''
  document.title = ''
})
