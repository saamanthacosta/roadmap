/**
 * First run: no saved settings, no saved sessions.
 *
 * The app must open on an empty transcript with four examples, stay unable to
 * send until a provider is configured, and honour the browser language before
 * the user has chosen one explicitly.
 */
import { en, pt } from './support/copy'
import { expect, test } from './support/app'

test.describe('first run', () => {
  test('starts empty with four examples and no listed session', async ({ app }) => {
    await app.start({ settings: null })

    await expect(app.page.getByTestId('chat-empty')).toBeVisible()
    await expect(app.page.getByTestId('chat-message')).toHaveCount(0)
    await expect(app.page.getByTestId('chat-example-button')).toHaveCount(4)

    await expect(app.page.getByTestId('chat-empty')).toContainText(en('empty.heading'))
    await expect(app.page.getByTestId('chat-empty')).toContainText(en('empty.hint'))
    await expect(app.page.getByTestId('chat-example-button').first()).toHaveText(
      en('examples.rust'),
    )

    // A fresh conversation is a draft: it is not listed until it has a user turn.
    await app.openSidebar()
    await expect(app.sidebar().getByTestId('sidebar-empty')).toHaveText(
      en('sidebar.empty'),
    )
    await expect(app.sidebar().getByTestId('sidebar-session-item')).toHaveCount(0)
  })

  test('keeps Send disabled until a provider is configured and links to settings', async ({
    app,
  }) => {
    await app.start({ settings: null })

    await app.type('Learn Rust')
    await expect(app.sendButton()).toBeDisabled()

    const unconfigured = app.page.getByTestId('composer-unconfigured')
    await expect(unconfigured).toBeVisible()
    await expect(unconfigured).toContainText(
      en('composer.unconfiguredPrefix', { provider: 'OpenAI' }),
    )
    await expect(unconfigured).toContainText(en('composer.unconfiguredSuffix'))

    await app.page.getByTestId('composer-settings-button').click()
    await expect(app.settingsDialog()).toBeVisible()
  })

  test('clicking an example fills the composer without sending', async ({ app }) => {
    await app.start()

    const example = app.page
      .getByTestId('chat-example-button')
      .filter({ hasText: en('examples.rust') })
    await example.click()

    await expect(app.composer()).toHaveValue(en('examples.rust'))
    await expect(app.page.getByTestId('chat-message')).toHaveCount(0)
    await expect(app.sendButton()).toBeEnabled()
  })

  test('uses the browser language before an explicit choice exists', async ({ app }) => {
    await app.start({ settings: null, browserLanguages: ['pt-BR', 'pt'] })

    await expect(app.page.locator('html')).toHaveAttribute('lang', 'pt-BR')
    await expect(app.page.getByTestId('chat-empty')).toContainText(pt('empty.heading'))
    await expect(app.page.getByTestId('chat-example-button').first()).toHaveText(
      pt('examples.rust'),
    )
  })
})
