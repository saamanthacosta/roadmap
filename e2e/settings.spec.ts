/**
 * AI settings modal: provider presets, key handling, persistence, validation
 * and the storage-blocked fallback.
 *
 * The suite never reaches a real provider. Tests point the saved Base URL at
 * the mock server, so a save/reload loop still exercises the real settings
 * store and the real request path.
 */
import type { LlmSettings } from '../src/lib/settings/llm-settings'
import { LLM_SETTINGS_STORAGE_KEY, maskKey } from '../src/lib/settings/llm-settings'
import { en } from './support/copy'
import { expect, test } from './support/app'

interface StoredSettings extends LlmSettings {
  version: number
}

test.describe('settings', () => {
  test('opens from the gear and closes with Escape, restoring focus', async ({ app }) => {
    await app.start()

    const gear = app.page.getByTestId('header-settings-button')
    await gear.focus()
    await gear.click()
    await expect(app.settingsDialog()).toBeVisible()
    await expect(app.page.getByTestId('settings-panel')).toBeVisible()

    await app.page.keyboard.press('Escape')
    await expect(app.settingsDialog()).toBeHidden()
    await expect(gear).toBeFocused()
  })

  test('provider select trigger has a 44px touch target and larger padding', async ({
    app,
  }) => {
    await app.start({ settings: { apiKey: 'sk-test-1234' } })
    await app.openSettings()

    const metrics = await app
      .page
      .getByTestId('settings-provider-select')
      .evaluate((element) => {
        const rect = element.getBoundingClientRect()
        const style = getComputedStyle(element)
        return {
          height: rect.height,
          paddingLeft: parseFloat(style.paddingLeft),
          paddingRight: parseFloat(style.paddingRight),
          paddingTop: parseFloat(style.paddingTop),
          paddingBottom: parseFloat(style.paddingBottom),
        }
      })

    expect(metrics.height).toBeGreaterThanOrEqual(44)
    expect(metrics.paddingLeft).toBeGreaterThanOrEqual(16)
    expect(metrics.paddingRight).toBeGreaterThanOrEqual(16)
    expect(metrics.paddingTop).toBeGreaterThanOrEqual(12)
    expect(metrics.paddingBottom).toBeGreaterThanOrEqual(12)
  })

  test('switching provider loads registry defaults and resets the saved key', async ({
    app,
  }) => {
    await app.start({ settings: { apiKey: 'sk-test-1234' } })
    await app.openSettings()

    await app.page.getByTestId('settings-provider-select').selectOption('anthropic')

    // Registry defaults for the newly chosen provider.
    await expect(app.page.getByTestId('settings-model-input')).toHaveValue(
      'claude-3-5-sonnet-latest',
    )
    await expect(app.page.getByTestId('settings-base-url-input')).toHaveValue(
      'https://api.anthropic.com/v1',
    )
    // The persisted key is still the old one until Save clears it.
    await expect(app.page.getByTestId('settings-masked-key')).toContainText('1234')

    // Save against the mock server so later requests stay hermetic.
    await app.page
      .getByTestId('settings-base-url-input')
      .fill(app.baseUrlFor('anthropic'))
    await app.page.getByTestId('settings-save-button').click()
    await expect(app.page.getByTestId('settings-save-status')).toHaveText(
      en('settings.saved'),
    )

    // The saved key is gone, so the input replaces the masked row.
    await expect(app.page.getByTestId('settings-api-key-input')).toBeVisible()
    await expect(app.page.getByTestId('settings-masked-key')).toHaveCount(0)

    const stored = await app.readJson<StoredSettings>(LLM_SETTINGS_STORAGE_KEY)
    expect(stored).toMatchObject({
      version: 1,
      providerId: 'anthropic',
      apiKey: '',
      model: 'claude-3-5-sonnet-latest',
      baseUrl: app.baseUrlFor('anthropic'),
    })

    await app.reload()
    await app.openSettings()
    await expect(app.page.getByTestId('settings-provider-select')).toHaveValue(
      'anthropic',
    )
    await expect(app.page.getByTestId('settings-api-key-input')).toHaveValue('')
  })

  test('saves model and key, then reloads them with a masked key', async ({ app }) => {
    await app.start({ settings: { apiKey: 'sk-test-1234' } })
    await app.openSettings()

    await expect(app.page.getByTestId('settings-masked-key')).toHaveText(
      maskKey('sk-test-1234'),
    )
    await app.page.getByTestId('settings-model-input').fill('gpt-e2e')
    await expect(app.page.getByTestId('settings-unsaved-indicator')).toBeVisible()

    await app.page.getByTestId('settings-save-button').click()
    await expect(app.page.getByTestId('settings-save-status')).toHaveText(
      en('settings.saved'),
    )
    await expect(app.page.getByTestId('settings-unsaved-indicator')).toHaveCount(0)

    await app.reload()
    await app.openSettings()
    await expect(app.page.getByTestId('settings-model-input')).toHaveValue('gpt-e2e')
    await expect(app.page.getByTestId('settings-masked-key')).toHaveText(
      maskKey('sk-test-1234'),
    )
  })

  test('clearing the key persists across reload', async ({ app }) => {
    await app.start({ settings: { apiKey: 'sk-test-1234' } })
    await app.openSettings()

    await app.page.getByTestId('settings-clear-key-button').click()
    await expect(app.page.getByTestId('settings-api-key-input')).toHaveValue('')
    await expect(app.page.getByTestId('settings-masked-key')).toHaveCount(0)

    await app.reload()
    await app.openSettings()
    await expect(app.page.getByTestId('settings-api-key-input')).toBeVisible()
    const stored = await app.readJson<StoredSettings>(LLM_SETTINGS_STORAGE_KEY)
    expect(stored?.apiKey).toBe('')
  })

  test('tests the draft configuration against the mock provider', async ({ app }) => {
    await app.start({ settings: { apiKey: 'sk-test-1234' } })
    const plan = app.mock.text('OK')
    await app.openSettings()

    await app.page.getByTestId('settings-model-input').fill('draft-model')
    await app.page.getByTestId('settings-test-button').click()
    const success = app.page.getByTestId('settings-test-success')
    await expect(success).toBeVisible()
    await expect(success).toContainText('draft-model')

    const request = await plan.request
    expect(request.path).toBe('/openai/v1/chat/completions')
    expect(request.headers['authorization']).toBe('Bearer sk-test-1234')
    expect((request.body as { model?: string }).model).toBe('draft-model')
    await expect(app.page.getByTestId('settings-test-success')).toContainText(
      'draft-model',
    )
  })

  test('shows an auth hint when the provider rejects the test request', async ({ app }) => {
    await app.start({ settings: { apiKey: 'sk-test-1234' } })
    app.mock.http(401, 'Unauthorized: invalid api key')
    await app.openSettings()

    await app.page.getByTestId('settings-test-button').click()
    const failure = app.page.getByTestId('settings-test-failure')
    await expect(failure).toBeVisible()
    await expect(failure).toContainText(en('chat.errorHint.auth'))
    await expect(failure).toContainText(en('chat.errorStatus', { status: 401 }))
  })

  test('warns about unsaved and unpersisted changes when storage is blocked', async ({
    app,
  }) => {
    await app.start({ blockWrites: true })
    await app.openSettings()

    await expect(app.page.getByTestId('settings-storage-notice')).toHaveText(
      en('settings.storageBlocked'),
    )

    await app.page.getByTestId('settings-model-input').fill('gpt-blocked')
    await expect(app.page.getByTestId('settings-unsaved-indicator')).toBeVisible()
    await app.page.getByTestId('settings-save-button').click()

    await expect(app.page.getByTestId('settings-save-status')).toHaveText(
      en('settings.saveFailed'),
    )
    // The draft is still applied in memory and can be retried.
    await expect(app.page.getByTestId('settings-save-button')).toBeEnabled()
  })
})
