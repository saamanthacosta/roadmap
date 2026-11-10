/**
 * Pure translation helpers shared by the React binding and the tests.
 *
 * Keeping lookup, interpolation, plural resolution and the error-code mapping
 * out of the component lets the dictionary contract be unit-tested without a
 * DOM or React renderer.
 */
import type { ProviderErrorCode } from '../llm/types'
import type { RoadmapDifficulty } from '../roadmap/types'
import { enUS, type MessageKey } from './dictionaries/en-US'

/** Values that may be interpolated into a `{placeholder}`. */
export type TranslationParams = Record<string, string | number>

/** Keys whose `.one` / `.other` variants are selected from `params.count`. */
export type PluralKey = 'roadmap.steps' | 'roadmap.parsed'

/** Any key `t()` accepts: a concrete message or a plural base. */
export type TranslationKey = MessageKey | PluralKey

/** A complete dictionary: every key, no extras. */
export type Dictionary = Record<MessageKey, string>

/** Dictionary key for every streaming failure category, including the generic one. */
export const ERROR_MESSAGE_KEYS: Record<ProviderErrorCode | 'generic', MessageKey> = {
  auth: 'errors.auth',
  rate_limit: 'errors.rate_limit',
  network: 'errors.network',
  bad_request: 'errors.bad_request',
  provider: 'errors.provider',
  generic: 'errors.generic',
}

/** Map a terminal stream error code onto its localized message key. */
export function errorMessageKey(code?: ProviderErrorCode): MessageKey {
  return code ? ERROR_MESSAGE_KEYS[code] : ERROR_MESSAGE_KEYS.generic
}

/** Roadmap difficulty enum → localized badge key. */
export const DIFFICULTY_MESSAGE_KEYS: Record<RoadmapDifficulty, MessageKey> = {
  beginner: 'difficulty.beginner',
  intermediate: 'difficulty.intermediate',
  advanced: 'difficulty.advanced',
}

/** True only in a Vite dev build; the guard keeps node imports safe. */
function isDev(): boolean {
  try {
    return Boolean((import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV)
  } catch {
    return false
  }
}

/** Resolve a plural base to its `.one` / `.other` key when `count` is a number. */
function resolveKey(
  dictionary: Record<string, string>,
  key: string,
  count?: string | number,
): string {
  if (typeof count === 'number') {
    const pluralKey = `${key}.${count === 1 ? 'one' : 'other'}`
    if (pluralKey in dictionary) return pluralKey
  }
  return key
}

/** Fill `{name}` placeholders; unknown placeholders are left untouched. */
function interpolate(template: string, params: TranslationParams): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
  )
}

/**
 * Translate one key with the active dictionary.
 *
 * A key missing from the active dictionary falls back to EN-US (and warns in
 * dev); if it is missing there too, the key itself is returned so the UI never
 * renders a blank.
 */
export function translate(
  dictionary: Dictionary,
  key: TranslationKey,
  params: TranslationParams = {},
  fallback: Dictionary = enUS as Dictionary,
): string {
  const active = dictionary as Record<string, string>
  const resolved = resolveKey(active, key, params.count)
  const own = active[resolved]

  if (own === undefined && isDev()) {
    console.warn(`[i18n] Missing "${key}" in the active dictionary; using EN-US.`)
  }

  const template = own ?? (fallback as Record<string, string>)[resolved]
  if (template === undefined) {
    if (isDev()) console.warn(`[i18n] Missing "${key}" in every dictionary.`)
    return key
  }
  return interpolate(template, params)
}
