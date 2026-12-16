import { describe, expect, it } from 'vitest'
import {
  PROVIDER_DETAIL_LIMIT,
  isAbortError,
  mapHttpError,
  mapHttpResponse,
  statusToCode,
  toProviderError,
} from '@/services/llm/errors'
import { ProviderError } from '@/services/llm/types'

describe('statusToCode', () => {
  it('classifies auth, rate limit, bad request and other failures', () => {
    expect(statusToCode(401)).toBe('auth')
    expect(statusToCode(403)).toBe('auth')
    expect(statusToCode(429)).toBe('rate_limit')
    expect(statusToCode(400)).toBe('bad_request')
    expect(statusToCode(422)).toBe('bad_request')
    expect(statusToCode(404)).toBe('provider')
    expect(statusToCode(500)).toBe('provider')
  })
})

describe('mapHttpError', () => {
  it('keeps the status and truncates the detail', () => {
    const error = mapHttpError(401, 'x'.repeat(1000))
    expect(error).toBeInstanceOf(ProviderError)
    expect(error.code).toBe('auth')
    expect(error.status).toBe(401)
    expect(error.message.length).toBeLessThan(600)
  })

  it('exposes the sanitized body as detail, capped at the limit', () => {
    const error = mapHttpError(401, `bad\u0000key ${'x'.repeat(1000)}`)

    expect(error.detail).toBeDefined()
    expect(error.detail).not.toContain('\u0000')
    expect(error.detail).toHaveLength(PROVIDER_DETAIL_LIMIT)
    expect(error.detail?.startsWith('badkey')).toBe(true)
  })

  it('omits detail when the response body is empty', () => {
    expect(mapHttpError(500).detail).toBeUndefined()
    expect(mapHttpError(500, '   ').detail).toBeUndefined()
  })
})

describe('mapHttpResponse', () => {
  it('reads the body into the error message and detail', async () => {
    const error = await mapHttpResponse(new Response('invalid api key', { status: 401 }))
    expect(error.code).toBe('auth')
    expect(error.message).toContain('invalid api key')
    expect(error.detail).toBe('invalid api key')
  })
})

describe('toProviderError', () => {
  it('passes an existing ProviderError through', () => {
    const original = new ProviderError('rate_limit', 'slow down')
    expect(toProviderError(original)).toBe(original)
  })

  it('maps a fetch TypeError to network', () => {
    expect(toProviderError(new TypeError('fetch failed')).code).toBe('network')
  })

  it('maps an AbortError to network', () => {
    const abort = new DOMException('Aborted', 'AbortError')
    expect(isAbortError(abort)).toBe(true)
    expect(toProviderError(abort).code).toBe('network')
  })

  it('maps anything else to provider', () => {
    expect(toProviderError('weird').code).toBe('provider')
  })
})
