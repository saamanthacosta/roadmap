/**
 * Keyboard and focus behaviour that axe cannot detect.
 *
 * These assertions extend (and do not duplicate) the keyboard coverage already
 * in `preferences.spec.ts`, `roadmap.spec.ts` and `settings.spec.ts`: Home/End
 * in both header listboxes, the session menu's menu keys, node-dialog tabs,
 * modal focus containment, logical tab order and a visible focus indicator.
 */
import { expect, test } from './support/app'
import { roadmapSession } from './support/app'

test.describe('a11y keyboard', () => {
  test('header listboxes support Enter, Space, arrows and Home/End', async ({ app }) => {
    await app.start()

    const language = app.page.getByTestId('header-language-trigger')
    await language.focus()
    await language.press('Enter')
    const languageMenu = app.page.getByTestId('header-language-menu')
    await expect(languageMenu).toBeVisible()

    const languageOptions = languageMenu.getByTestId('header-language-option')
    await app.page.keyboard.press('Home')
    await expect(languageOptions.first()).toBeFocused()
    await app.page.keyboard.press('End')
    await expect(languageOptions.last()).toBeFocused()
    await app.page.keyboard.press('ArrowDown')
    const firstLocale = await languageOptions.first().getAttribute('data-locale')
    await expect(languageOptions.first()).toBeFocused()

    // Space activates the focused option, exactly like Enter would.
    await app.page.keyboard.press(' ')
    await expect(languageMenu).toHaveCount(0)
    await expect(app.page.locator('html')).toHaveAttribute('lang', firstLocale ?? '')
    await expect(language).toBeFocused()

    const theme = app.page.getByTestId('header-theme-trigger')
    await theme.focus()
    await theme.press(' ')
    const themeMenu = app.page.getByTestId('header-theme-menu')
    await expect(themeMenu).toBeVisible()
    const themeOptions = themeMenu.getByTestId('header-theme-option')
    await app.page.keyboard.press('End')
    await expect(themeOptions.last()).toBeFocused()
    await app.page.keyboard.press('Home')
    await expect(themeOptions.first()).toBeFocused()
    await app.page.keyboard.press('ArrowDown')
    await expect(themeOptions.nth(1)).toBeFocused()
    await app.page.keyboard.press('Enter')
    await expect(themeMenu).toHaveCount(0)
    await expect(theme).toBeFocused()
  })

  test('session menu supports arrows, Home/End and Escape with focus return', async ({
    app,
  }) => {
    await app.start({
      sessions: [roadmapSession(), roadmapSession({ id: 'session-two', title: 'Second' })],
    })
    await app.openSidebar()

    const item = app.sessionItem('session-rust')
    const trigger = item.getByTestId('sidebar-session-menu-trigger')
    await trigger.focus()
    await trigger.press('Enter')

    const menu = item.getByTestId('sidebar-session-menu')
    await expect(menu).toBeVisible()
    const rename = menu.getByTestId('sidebar-session-rename-button')
    const remove = menu.getByTestId('sidebar-session-delete-button')
    await expect(rename).toBeFocused()

    await app.page.keyboard.press('ArrowDown')
    await expect(remove).toBeFocused()
    await app.page.keyboard.press('Home')
    await expect(rename).toBeFocused()
    await app.page.keyboard.press('End')
    await expect(remove).toBeFocused()
    await app.page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })

  test('node-dialog tabs support arrows and Home/End', async ({ app }) => {
    test.skip(app.viewport().width >= 768, 'tabs only exist in the narrow layout')
    await app.start({ sessions: [roadmapSession()] })
    await app.openNode('ownership')

    const details = app.page.getByTestId('node-details-tab')
    const chat = app.page.getByTestId('node-chat-tab')
    await details.focus()

    await app.page.keyboard.press('ArrowRight')
    await expect(chat).toBeFocused()
    await expect(chat).toHaveAttribute('aria-selected', 'true')
    await expect(chat).toHaveAttribute('tabindex', '0')
    await expect(details).toHaveAttribute('tabindex', '-1')

    await app.page.keyboard.press('Home')
    await expect(details).toBeFocused()
    await expect(details).toHaveAttribute('aria-selected', 'true')

    await app.page.keyboard.press('End')
    await expect(chat).toBeFocused()
    await expect(app.page.getByTestId('node-chat')).toBeVisible()

    await app.page.keyboard.press('Escape')
    await expect(app.nodeDialog()).toBeHidden()
    await expect(app.node('ownership')).toBeFocused()
  })

  test('modal dialogs contain focus while tabbing', async ({ app }) => {
    await app.start()
    await app.openSettings()

    const dialog = app.settingsDialog()
    // Chromium's native modal focus cycle hands focus to the browser chrome
    // (reported as `document.body`) for the single Tab/Shift+Tab that crosses
    // the dialog boundary. Page content stays inert during that step, so the
    // meaningful assertion is that focus never reaches a focusable element
    // outside the dialog and always returns into it.
    const focusState = () =>
      app.page.evaluate(() => {
        const element = document.activeElement as HTMLElement | null
        const dialogElement = document.querySelector('[data-testid="settings-dialog"]')
        const inside = dialogElement?.contains(element ?? null) ?? false
        const focusableOutside =
          element !== null &&
          element !== document.body &&
          !inside &&
          element.matches(
            'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])',
          )
        return { inside, focusableOutside }
      })

    let insideSteps = 0
    for (let step = 0; step < 20; step += 1) {
      await app.page.keyboard.press('Tab')
      const state = await focusState()
      expect(state.focusableOutside, `focus reached page content on Tab #${step + 1}`).toBe(false)
      if (state.inside) insideSteps += 1
    }
    expect(insideSteps).toBeGreaterThan(15)

    for (let step = 0; step < 10; step += 1) {
      await app.page.keyboard.press('Shift+Tab')
      const state = await focusState()
      expect(
        state.focusableOutside,
        `focus reached page content on Shift+Tab #${step + 1}`,
      ).toBe(false)
    }
    const afterCycle = await focusState()
    expect(afterCycle.inside).toBe(true)

    await app.page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(app.page.getByTestId('header-settings-button')).toBeFocused()
  })

  test('tab order follows the header controls and the composer', async ({ app }) => {
    await app.start()

    const language = app.page.getByTestId('header-language-trigger')
    const theme = app.page.getByTestId('header-theme-trigger')
    const settings = app.page.getByTestId('header-settings-button')
    await language.focus()

    await app.page.keyboard.press('Tab')
    await expect(theme).toBeFocused()
    if (app.viewport().width < 1024) {
      await app.page.keyboard.press('Tab')
      await expect(app.page.getByTestId('header-study-tools-toggle-button')).toBeFocused()
    }
    await app.page.keyboard.press('Tab')
    await expect(settings).toBeFocused()

    await app.page.keyboard.press('Shift+Tab')
    if (app.viewport().width < 1024) {
      await expect(app.page.getByTestId('header-study-tools-toggle-button')).toBeFocused()
    } else {
      await expect(theme).toBeFocused()
    }
  })

  test('primary controls expose a visible focus indicator', async ({ app }) => {
    await app.start()

    await app.composer().fill('Learn Rust')
    await app.composer().focus()
    await app.page.keyboard.press('Tab')
    const send = app.sendButton()
    await expect(send).toBeFocused()

    const style = await send.evaluate((element) => {
      const computed = getComputedStyle(element)
      return { outline: computed.outlineStyle, shadow: computed.boxShadow }
    })
    expect(
      style.outline !== 'none' || style.shadow !== 'none',
      'the focused Send button must paint an outline or ring',
    ).toBe(true)
  })
})
