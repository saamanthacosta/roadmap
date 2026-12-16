/**
 * Preferences and chrome: language, theme, mobile drawers and header menus.
 *
 * Language/theme assertions read the same dictionaries as the app; no literal
 * English or Portuguese copy and no styling class outside the documented
 * `dark` theme hook and drawer breakpoints.
 */
import type { Locator } from '@playwright/test'
import { LOCALE_STORAGE_KEY } from '../src/lib/i18n/locale'
import { THEME_STORAGE_KEY } from '../src/lib/theme/theme'
import { en, pt } from './support/copy'
import { expect, test, roadmapSession } from './support/app'

async function boxMetrics(locator: Locator) {
  return locator.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    return {
      width: rect.width,
      height: rect.height,
      left: rect.left,
      right: rect.right,
      paddingLeft: parseFloat(style.paddingLeft),
      paddingRight: parseFloat(style.paddingRight),
    }
  })
}

test.describe('preferences', () => {
  test('switches between EN-US and PT-BR and persists the choice', async ({ app }) => {
    await app.start({ locale: 'en-US' })

    const language = app.page.getByTestId('header-language-trigger')
    await expect(language).toHaveAttribute(
      'aria-label',
      en('header.languageTrigger', { language: en('locale.en-US') }),
    )

    await language.click()
    await app.page
      .locator('[data-testid="header-language-option"][data-locale="pt-BR"]')
      .click()

    await expect(app.page.locator('html')).toHaveAttribute('lang', 'pt-BR')
    await expect(language).toHaveAttribute(
      'aria-label',
      pt('header.languageTrigger', { language: pt('locale.pt-BR') }),
    )
    await expect(app.page.getByTestId('chat-empty')).toContainText(pt('empty.heading'))
    expect(await app.readStorage(LOCALE_STORAGE_KEY)).toBe('pt-BR')

    await app.reload()
    await expect(app.page.locator('html')).toHaveAttribute('lang', 'pt-BR')
    await expect(app.page.getByTestId('chat-empty')).toContainText(pt('empty.heading'))

    await app.page.getByTestId('header-language-trigger').click()
    await app.page
      .locator('[data-testid="header-language-option"][data-locale="en-US"]')
      .click()
    await expect(app.page.locator('html')).toHaveAttribute('lang', 'en-US')
    await expect(app.page.getByTestId('chat-empty')).toContainText(en('empty.heading'))
  })

  test('switches theme modes and follows the emulated system preference', async ({
    app,
  }) => {
    await app.start({ theme: 'light' })
    const html = app.page.locator('html')
    const theme = app.page.getByTestId('header-theme-trigger')
    await expect(html).not.toHaveClass(/\bdark\b/)

    await theme.click()
    await app.page
      .locator('[data-testid="header-theme-option"][data-theme="dark"]')
      .click()
    await expect(html).toHaveClass(/\bdark\b/)
    expect(await app.readStorage(THEME_STORAGE_KEY)).toBe('dark')

    await app.reload()
    await expect(app.page.locator('html')).toHaveClass(/\bdark\b/)

    await app.page.emulateMedia({ colorScheme: 'dark' })
    await app.page.getByTestId('header-theme-trigger').click()
    await app.page
      .locator('[data-testid="header-theme-option"][data-theme="system"]')
      .click()
    await expect(app.page.locator('html')).toHaveClass(/\bdark\b/)
    expect(await app.readStorage(THEME_STORAGE_KEY)).toBe('system')

    await app.page.emulateMedia({ colorScheme: 'light' })
    await expect(app.page.locator('html')).not.toHaveClass(/\bdark\b/)
  })

  test('header menus close on Escape and return focus to their trigger', async ({
    app,
  }) => {
    await app.start()

    const language = app.page.getByTestId('header-language-trigger')
    await language.focus()
    await language.press('Enter')
    await expect(app.page.getByTestId('header-language-menu')).toBeVisible()
    await app.page.keyboard.press('Escape')
    await expect(app.page.getByTestId('header-language-menu')).toHaveCount(0)
    await expect(language).toBeFocused()

    const theme = app.page.getByTestId('header-theme-trigger')
    await theme.focus()
    await theme.press('Enter')
    await expect(app.page.getByTestId('header-theme-menu')).toBeVisible()
    await app.page.keyboard.press('Escape')
    await expect(app.page.getByTestId('header-theme-menu')).toHaveCount(0)
    await expect(theme).toBeFocused()
  })

  test('dropdown triggers and option rows meet 44px targets with larger padding', async ({
    app,
  }) => {
    await app.start({
      sessions: [roadmapSession({ title: 'A deliberately long session title for narrow viewports' })],
    })
    const viewportWidth = app.viewport().width

    const language = app.page.getByTestId('header-language-trigger')
    const languageBox = await boxMetrics(language)
    expect(languageBox.height).toBeGreaterThanOrEqual(44)
    expect(languageBox.width).toBeGreaterThanOrEqual(44)
    await language.click()
    const languageMenu = app.page.getByTestId('header-language-menu')
    await expect(languageMenu).toBeVisible()
    const languageMenuBox = await boxMetrics(languageMenu)
    expect(languageMenuBox.left).toBeGreaterThanOrEqual(0)
    expect(languageMenuBox.right).toBeLessThanOrEqual(viewportWidth)
    for (const option of await app.page.getByTestId('header-language-option').all()) {
      const box = await boxMetrics(option)
      expect(box.height).toBeGreaterThanOrEqual(44)
      expect(box.paddingLeft).toBeGreaterThanOrEqual(16)
      expect(box.paddingRight).toBeGreaterThanOrEqual(16)
    }
    await app.page.keyboard.press('Escape')

    const theme = app.page.getByTestId('header-theme-trigger')
    const themeBox = await boxMetrics(theme)
    expect(themeBox.height).toBeGreaterThanOrEqual(44)
    expect(themeBox.width).toBeGreaterThanOrEqual(44)
    await theme.click()
    const themeMenu = app.page.getByTestId('header-theme-menu')
    await expect(themeMenu).toBeVisible()
    const themeMenuBox = await boxMetrics(themeMenu)
    expect(themeMenuBox.left).toBeGreaterThanOrEqual(0)
    expect(themeMenuBox.right).toBeLessThanOrEqual(viewportWidth)
    for (const option of await app.page.getByTestId('header-theme-option').all()) {
      const box = await boxMetrics(option)
      expect(box.height).toBeGreaterThanOrEqual(44)
      expect(box.paddingLeft).toBeGreaterThanOrEqual(16)
      expect(box.paddingRight).toBeGreaterThanOrEqual(16)
    }
    await app.page.keyboard.press('Escape')

    await app.openSidebar()
    const item = app.sessionItem('session-rust')
    const trigger = item.getByTestId('sidebar-session-menu-trigger')
    const triggerBox = await boxMetrics(trigger)
    expect(triggerBox.height).toBeGreaterThanOrEqual(44)
    expect(triggerBox.width).toBeGreaterThanOrEqual(44)
    await trigger.click()
    const sessionMenu = item.getByTestId('sidebar-session-menu')
    await expect(sessionMenu).toBeVisible()
    const sessionMenuBox = await boxMetrics(sessionMenu)
    expect(sessionMenuBox.left).toBeGreaterThanOrEqual(0)
    expect(sessionMenuBox.right).toBeLessThanOrEqual(viewportWidth)
    for (const testId of [
      'sidebar-session-rename-button',
      'sidebar-session-delete-button',
    ]) {
      const box = await boxMetrics(item.getByTestId(testId))
      expect(box.height).toBeGreaterThanOrEqual(44)
      expect(box.paddingLeft).toBeGreaterThanOrEqual(16)
      expect(box.paddingRight).toBeGreaterThanOrEqual(16)
    }
  })

  test('mobile drawers close on Escape and scope duplicate test ids', async ({ app }) => {
    test.skip(!app.isNarrowSidebar(), 'mobile drawer coverage')
    await app.start({ sessions: [roadmapSession()] })

    const sidebarToggle = app.page.getByTestId('header-sidebar-toggle-button')
    await sidebarToggle.click()
    const sidebar = app.page.getByTestId('sidebar-drawer')
    await expect(sidebar).toBeVisible()

    // The hidden desktop aside stays in the DOM; scoped queries see one copy.
    await expect(app.page.getByTestId('sidebar-session-item')).toHaveCount(2)
    await expect(
      app.sidebar().getByTestId('sidebar-session-item'),
    ).toHaveCount(1)

    await app.page.keyboard.press('Escape')
    await expect(sidebar).toBeHidden()
    await expect(sidebarToggle).toBeFocused()

    const studyToggle = app.page.getByTestId('header-study-tools-toggle-button')
    await studyToggle.click()
    const study = app.page.getByTestId('study-drawer')
    await expect(study).toBeVisible()
    await expect(
      app.page.getByTestId('study-tool-button'),
    ).toHaveCount(12)
    await expect(app.studyTools().getByTestId('study-tool-button')).toHaveCount(6)

    await app.page.keyboard.press('Escape')
    await expect(study).toBeHidden()
    await expect(studyToggle).toBeFocused()
  })
})
