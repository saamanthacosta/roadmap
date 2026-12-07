/**
 * Shared mapping from a classified provider failure to its message key.
 *
 * `TurnNotice` and the settings validation card both render the same hints, so
 * the table lives here instead of in either component. `describeProviderFailure`
 * in `error-hints.ts` remains the single place that classifies failures.
 */
import type { MessageKey } from '../i18n/dictionaries/en-US'
import type { ProviderFailureKind } from './error-hints'

export const PROVIDER_FAILURE_HINT_KEYS: Record<ProviderFailureKind, MessageKey> = {
  'missing-key': 'chat.errorHint.missingKey',
  auth: 'chat.errorHint.auth',
  model: 'chat.errorHint.model',
  'base-url': 'chat.errorHint.baseUrl',
  network: 'chat.errorHint.network',
  timeout: 'chat.errorHint.timeout',
  'rate-limit': 'chat.errorHint.rateLimit',
  provider: 'chat.errorHint.provider',
  generic: 'chat.errorHint.generic',
}
