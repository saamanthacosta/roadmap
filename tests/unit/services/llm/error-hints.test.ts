import { describe, expect, it } from 'vitest'
import { describeProviderFailure, type ProviderFailure } from '@/services/llm/error-hints'

const hint = (failure: ProviderFailure) => describeProviderFailure(failure)

describe('describeProviderFailure', () => {
  it('classifies a pre-request missing key before anything else', () => {
    expect(hint({ code: 'auth', message: 'OpenAI requires an API key' })).toEqual({
      kind: 'missing-key',
      showSettingsAction: true,
    })
  })

  it.each([401, 403])('classifies HTTP %i as auth', (status) => {
    expect(hint({ code: 'auth', status, detail: '{"error":"invalid api key"}' })).toEqual({
      kind: 'auth',
      showSettingsAction: true,
    })
  })

  it('classifies a 400 that mentions the model as a model problem', () => {
    expect(
      hint({
        code: 'bad_request',
        status: 400,
        detail: 'The model gpt-9 does not exist',
      }),
    ).toEqual({ kind: 'model', showSettingsAction: true })
  })

  it('classifies a 404 whose body mentions the model as a model problem', () => {
    expect(
      hint({ code: 'provider', status: 404, detail: '{"code":"model_not_found"}' }),
    ).toEqual({ kind: 'model', showSettingsAction: true })
  })

  it('classifies a bare 404 (for example HTML from a wrong path) as a base-URL problem', () => {
    expect(
      hint({ code: 'provider', status: 404, detail: '<html>Cannot POST /chat/completions</html>' }),
    ).toEqual({ kind: 'base-url', showSettingsAction: true })
  })

  it('classifies a network failure', () => {
    expect(hint({ code: 'network', message: 'Network request failed' })).toEqual({
      kind: 'network',
      showSettingsAction: false,
    })
  })

  it('distinguishes a timeout from a generic network failure', () => {
    expect(
      hint({ code: 'network', message: 'The provider request timed out' }),
    ).toEqual({ kind: 'timeout', showSettingsAction: false })
  })

  it('classifies a 429 as rate limiting', () => {
    expect(hint({ code: 'rate_limit', status: 429 })).toEqual({
      kind: 'rate-limit',
      showSettingsAction: false,
    })
  })

  it('classifies a 5xx as a provider failure', () => {
    expect(hint({ code: 'provider', status: 500, detail: 'internal error' })).toEqual({
      kind: 'provider',
      showSettingsAction: false,
    })
  })

  it('falls back to generic for an unrecognizable 400', () => {
    expect(hint({ code: 'bad_request', status: 400, detail: 'nope' })).toEqual({
      kind: 'generic',
      showSettingsAction: false,
    })
  })

  it('falls back to generic for an unknown failure with no metadata', () => {
    expect(hint({})).toEqual({ kind: 'generic', showSettingsAction: false })
  })

  it('never echoes the raw message in the result', () => {
    const result = hint({
      code: 'provider',
      status: 500,
      message: 'secret sk-live-123 should never appear',
    })

    expect(JSON.stringify(result)).not.toContain('sk-live-123')
  })
})
