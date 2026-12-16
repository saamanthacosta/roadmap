import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PAGES_BASE_PATH,
  normalizeBasePath,
  resolvePagesBasePath,
} from '@/utils/build/base-path'

describe('normalizeBasePath', () => {
  it('defaults to the root when unset or empty', () => {
    expect(normalizeBasePath(undefined)).toBe('/')
    expect(normalizeBasePath('')).toBe('/')
    expect(normalizeBasePath('   ')).toBe('/')
  })

  it('adds the trailing slash and trims surrounding whitespace', () => {
    expect(normalizeBasePath('/roadmap')).toBe('/roadmap/')
    expect(normalizeBasePath('/roadmap/')).toBe('/roadmap/')
    expect(normalizeBasePath('  /roadmap  ')).toBe('/roadmap/')
    expect(normalizeBasePath('/')).toBe('/')
  })

  it('collapses repeated inner slashes', () => {
    expect(normalizeBasePath('/nested//path//')).toBe('/nested/path/')
  })

  it('falls back for malformed values', () => {
    expect(normalizeBasePath('roadmap')).toBe('/')
    expect(normalizeBasePath('https://example.com/roadmap/')).toBe('/')
    expect(normalizeBasePath('//example.com')).toBe('/')
    expect(normalizeBasePath('/roadmap?x=1')).toBe('/')
    expect(normalizeBasePath('/roadmap#top')).toBe('/')
    expect(normalizeBasePath('/road map')).toBe('/')
    expect(normalizeBasePath('/roadmap\\')).toBe('/')
    expect(normalizeBasePath('/a/../b')).toBe('/')
  })

  it('uses a custom fallback for malformed values', () => {
    expect(normalizeBasePath('bad', '/roadmap/')).toBe('/roadmap/')
  })
})

describe('resolvePagesBasePath', () => {
  it('defaults to the project Pages subpath when unset or malformed', () => {
    expect(resolvePagesBasePath(undefined)).toBe(DEFAULT_PAGES_BASE_PATH)
    expect(resolvePagesBasePath('')).toBe('/roadmap/')
    expect(resolvePagesBasePath('not a path')).toBe('/roadmap/')
    expect(resolvePagesBasePath('//example.com')).toBe('/roadmap/')
  })

  it('keeps a valid override, including the root for a custom domain', () => {
    expect(resolvePagesBasePath('/')).toBe('/')
    expect(resolvePagesBasePath('/study-roadmap/')).toBe('/study-roadmap/')
    expect(resolvePagesBasePath('/nested/app')).toBe('/nested/app/')
  })
})
