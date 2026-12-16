/**
 * Pure reconciliation between the settings panel's draft and the persisted
 * settings it is derived from.
 *
 * Every settings update that reaches the panel goes through this helper instead
 * of being adopted or ignored wholesale. A clean draft takes the new settings in
 * full; a dirty draft keeps only the fields the user actually edited and follows
 * the persisted value for the rest. That is what makes "Clear key" and cross-tab
 * saves update untouched fields without reverting unsaved edits.
 *
 * The provider id is a hard boundary: keys, models and base URLs belong to one
 * provider, so fields are never merged across two provider ids. Switching
 * provider in the panel keeps the whole reset draft; an external provider switch
 * is only adopted while this draft is clean.
 *
 * No React, storage or i18n imports — this stays a plain function so it can be
 * unit-tested in the Node environment.
 */
import type { LlmSettings } from '@/services/settings/llm-settings'

/** The four fields reconciled between draft and persisted settings. */
const SETTINGS_FIELDS = ['providerId', 'apiKey', 'baseUrl', 'model'] as const

/** True when the draft still matches the persisted settings it started from. */
function isCleanDraft(draft: LlmSettings, previous: LlmSettings): boolean {
  return SETTINGS_FIELDS.every((field) => draft[field] === previous[field])
}

/**
 * Reconcile a draft with the settings that just reached the panel.
 *
 * - In-panel provider switch (`draft.providerId !== previous.providerId`): keep
 *   the whole draft — the switch intentionally reset it to the new provider's
 *   defaults, and no persisted field belongs to that provider.
 * - Clean draft: adopt `next` wholesale.
 * - External provider switch while dirty: keep the draft provider and fields.
 * - Dirty draft: keep each field the user edited (differs from `previous`) and
 *   adopt `next` for each field they left untouched.
 */
export function reconcileSettingsDraft(
  draft: LlmSettings,
  previous: LlmSettings,
  next: LlmSettings,
): LlmSettings {
  if (draft.providerId !== previous.providerId) return draft
  if (isCleanDraft(draft, previous)) return next
  if (next.providerId !== previous.providerId) return draft

  const merged: LlmSettings = { ...draft }
  for (const field of SETTINGS_FIELDS) {
    if (draft[field] === previous[field]) merged[field] = next[field]
  }
  return merged
}
