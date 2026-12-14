/**
 * Dictionary-backed assertions.
 *
 * Specs must never hard-code English (or Portuguese) UI copy. They ask this
 * helper for the expected sentence from the same dictionary the app uses, so a
 * wording change updates the app and the test together. The PT-BR dictionary is
 * checked for key parity with EN-US at compile time.
 */
import { enUS, type MessageKey } from '../../src/lib/i18n/dictionaries/en-US'
import { ptBR } from '../../src/lib/i18n/dictionaries/pt-BR'
import type { Locale } from '../../src/lib/i18n/locale'
import {
  translate,
  type Dictionary,
  type TranslationKey,
  type TranslationParams,
} from '../../src/lib/i18n/translate'

const DICTIONARIES: Record<Locale, Dictionary> = {
  'en-US': enUS,
  'pt-BR': ptBR,
}

/** Translate `key` the way the app would for `locale`. */
export function copy(
  locale: Locale,
  key: TranslationKey,
  params?: TranslationParams,
): string {
  return translate(DICTIONARIES[locale], key, params)
}

/** Shorthand for the EN-US sentence. */
export function en(key: TranslationKey, params?: TranslationParams): string {
  return copy('en-US', key, params)
}

/** Shorthand for the PT-BR sentence. */
export function pt(key: TranslationKey, params?: TranslationParams): string {
  return copy('pt-BR', key, params)
}

export type { MessageKey }
