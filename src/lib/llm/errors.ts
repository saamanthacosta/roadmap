/**
 * Mapping from transport/HTTP failures to the layer's single error type.
 *
 * Adapters never let a raw `fetch` rejection, `TypeError` or `DOMException`
 * escape: every failure becomes a typed `ProviderError`.
 */
import { ProviderError, type ProviderErrorCode } from './types'

/** HTTP 401/403 → auth, 429 → rate_limit, 400/422 → bad_request, else provider. */
export function statusToCode(status: number): ProviderErrorCode {
  if (status === 401 || status === 403) return 'auth'
  if (status === 429) return 'rate_limit'
  if (status === 400 || status === 422) return 'bad_request'
  return 'provider'
}

export function mapHttpError(status: number, detail = ''): ProviderError {
  const trimmed = detail.trim()
  const suffix = trimmed.length > 0 ? `: ${trimmed.slice(0, 500)}` : ''
  return new ProviderError(
    statusToCode(status),
    `Provider request failed with HTTP ${status}${suffix}`,
    { status },
  )
}

/** Read a response body for diagnostics without letting a read error mask the status. */
export async function mapHttpResponse(response: Response): Promise<ProviderError> {
  let detail = ''
  try {
    detail = await response.text()
  } catch {
    detail = ''
  }
  return mapHttpError(response.status, detail)
}

export function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { name?: unknown }).name === 'AbortError'
  )
}

/**
 * Normalize any thrown value into a `ProviderError`.
 *
 * - an existing `ProviderError` passes through untouched;
 * - aborts and `TypeError`s from `fetch` become `network`;
 * - everything else becomes `provider`.
 */
export function toProviderError(err: unknown): ProviderError {
  if (err instanceof ProviderError) return err
  if (isAbortError(err)) {
    return new ProviderError('network', 'The provider request was aborted', { cause: err })
  }
  if (err instanceof TypeError) {
    return new ProviderError('network', 'Network request failed', { cause: err })
  }
  return new ProviderError(
    'provider',
    err instanceof Error ? err.message : String(err),
    { cause: err },
  )
}
