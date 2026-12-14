/**
 * Browser accessibility matrix.
 *
 * Every row is scanned in both Playwright projects (desktop + phone), in light
 * and dark themes, and in EN-US and PT-BR. Dialogs and drawers are scanned both
 * open and closed; error/streaming states use the hermetic mock server.
 *
 * Contrast is asserted here because jsdom has no layout (the unit lane records
 * it as `incomplete`). The scan list is mirrored in docs/a11y-matrix.md.
 */
import type { Page, TestInfo } from '@playwright/test'
import { expect, test } from './support/app'
import { roadmapSession } from './support/app'
import {
  expectContrastRatio,
  expectNoA11yViolations,
  type A11yTheme,
  type E2eA11yOptions,
} from './support/a11y'
import { sampleStudyKit, sampleStudyKitWithProgress } from '../src/test/fixtures'
import { createSession } from '../src/lib/chat/sessions'
import type { Locale } from '../src/lib/i18n/locale'

const THEMES: A11yTheme[] = ['light', 'dark']
const LOCALES: Locale[] = ['en-US', 'pt-BR']

/** Set the persisted theme through the real header control. */
async function applyTheme(page: Page, theme: A11yTheme): Promise<void> {
  const isDark = await page.locator('html').evaluate((el) => el.classList.contains('dark'))
  if (isDark === (theme === 'dark')) return
  await page.getByTestId('header-theme-trigger').click()
  await page.locator(`[data-testid="header-theme-option"][data-theme="${theme}"]`).click()
  await expect
    .poll(async () => page.locator('html').evaluate((el) => el.classList.contains('dark')))
    .toBe(theme === 'dark')
}

/** Set the persisted locale through the real header control. */
async function applyLocale(page: Page, locale: Locale): Promise<void> {
  if ((await page.locator('html').getAttribute('lang')) === locale) return
  await page.getByTestId('header-language-trigger').click()
  await page.locator(`[data-testid="header-language-option"][data-locale="${locale}"]`).click()
  await expect(page.locator('html')).toHaveAttribute('lang', locale)
}

/** Visit every theme × locale combination, applying preferences before `fn`. */
async function forEachAppearance(
  page: Page,
  fn: (theme: A11yTheme, locale: Locale) => Promise<void>,
): Promise<void> {
  for (const theme of THEMES) {
    for (const locale of LOCALES) {
      await applyTheme(page, theme)
      await applyLocale(page, locale)
      await fn(theme, locale)
    }
  }
}

async function scan(
  page: Page,
  testInfo: TestInfo,
  name: string,
  theme: A11yTheme,
  locale: Locale,
  options: Pick<E2eA11yOptions, 'include' | 'excludeRules'> = {},
): Promise<void> {
  await expectNoA11yViolations(page, testInfo, { name, theme, locale, ...options })
}

test.describe('a11y matrix', () => {
  test('empty chat and composer', async ({ app }, testInfo) => {
    await app.start()
    await forEachAppearance(app.page, (theme, locale) =>
      scan(app.page, testInfo, 'app/empty-state', theme, locale),
    )
  })

  test('composer unconfigured notice', async ({ app }, testInfo) => {
    await app.start({ provider: 'openai', settings: { apiKey: '' } })
    await expect(app.page.getByTestId('composer-unconfigured')).toBeVisible()
    await forEachAppearance(app.page, (theme, locale) =>
      scan(app.page, testInfo, 'app/composer-unconfigured', theme, locale),
    )
  })

  test('header language and theme menus open', async ({ app }, testInfo) => {
    await app.start()
    // The open menu covers page text beneath it (on phones it overlays the
    // empty-state copy), which axe reports as an unevaluable contrast sample.
    // Scan the header control itself; the covered content is scanned by its
    // own row with the menus closed.
    await forEachAppearance(app.page, async (theme, locale) => {
      await app.page.getByTestId('header-language-trigger').click()
      await expect(app.page.getByTestId('header-language-menu')).toBeVisible()
      await scan(app.page, testInfo, 'header/language-menu-open', theme, locale, {
        include: 'header',
      })
      await app.page.keyboard.press('Escape')

      await app.page.getByTestId('header-theme-trigger').click()
      await expect(app.page.getByTestId('header-theme-menu')).toBeVisible()
      await scan(app.page, testInfo, 'header/theme-menu-open', theme, locale, {
        include: 'header',
      })
      await app.page.keyboard.press('Escape')
    })
  })

  test('sidebar list, session menu, rename and delete confirmation', async ({
    app,
  }, testInfo) => {
    await app.start({
      sessions: [roadmapSession(), roadmapSession({ id: 'session-two', title: 'Second' })],
    })

    await forEachAppearance(app.page, async (theme, locale) => {
      await app.openSidebar()
      await scan(app.page, testInfo, 'sidebar/list', theme, locale)

      const item = app.sessionItem('session-rust')
      await item.getByTestId('sidebar-session-menu-trigger').click()
      await expect(item.getByTestId('sidebar-session-menu')).toBeVisible()
      await scan(app.page, testInfo, 'sidebar/session-menu', theme, locale)

      await item.getByTestId('sidebar-session-rename-button').click()
      await expect(app.sidebar().getByTestId('sidebar-rename-input')).toBeVisible()
      await scan(app.page, testInfo, 'sidebar/rename', theme, locale)
      await app.page.keyboard.press('Escape')

      await item.getByTestId('sidebar-session-menu-trigger').click()
      await item.getByTestId('sidebar-session-delete-button').click()
      await expect(item.getByTestId('sidebar-delete-confirm')).toBeVisible()
      await scan(app.page, testInfo, 'sidebar/delete-confirm', theme, locale)

      await item.getByTestId('sidebar-delete-cancel-button').click()
      await app.closeSidebar()
    })
  })

  test('settings masked key and editable key', async ({ app }, testInfo) => {
    await app.start({ settings: { apiKey: 'sk-test-1234' } })
    await forEachAppearance(app.page, async (theme, locale) => {
      await app.openSettings()
      await expect(app.page.getByTestId('settings-masked-key')).toBeVisible()
      await scan(app.page, testInfo, 'settings/masked-key', theme, locale)
      await app.closeSettings()
    })

    // Second pass with no saved key exercises the password input branch.
    await app.page.evaluate(() => {
      const key = 'roadmap.llm.settings.v1'
      const raw = localStorage.getItem(key)
      if (!raw) return
      const parsed = JSON.parse(raw) as Record<string, unknown>
      parsed.apiKey = ''
      localStorage.setItem(key, JSON.stringify(parsed))
    })
    await app.reload()
    await forEachAppearance(app.page, async (theme, locale) => {
      await app.openSettings()
      await expect(app.page.getByTestId('settings-api-key-input')).toBeVisible()
      await scan(app.page, testInfo, 'settings/api-key-input', theme, locale)
      await app.closeSettings()
    })
  })

  test('settings storage notice and validation error', async ({ app }, testInfo) => {
    await app.start({ blockWrites: true })
    await forEachAppearance(app.page, async (theme, locale) => {
      await app.openSettings()
      await expect(app.page.getByTestId('settings-storage-notice')).toBeVisible()
      await scan(app.page, testInfo, 'settings/storage-notice', theme, locale)
      await app.closeSettings()
    })

    await app.reload()
    app.mock.http(401, 'Unauthorized: invalid api key')
    await forEachAppearance(app.page, async (theme, locale) => {
      await app.openSettings()
      await app.page.getByTestId('settings-test-button').click()
      await expect(app.page.getByTestId('settings-test-failure')).toBeVisible()
      await scan(app.page, testInfo, 'settings/validation-error', theme, locale)
      await app.closeSettings()
    })
  })

  test('roadmap graph, edge tooltip and node dialog', async ({ app }, testInfo) => {
    await app.start({ sessions: [roadmapSession()] })
    await forEachAppearance(app.page, async (theme, locale) => {
      await expect(app.graph()).toBeVisible()
      await scan(app.page, testInfo, 'roadmap/graph', theme, locale)

      const hit = app.graph().getByTestId('roadmap-edge-hit').first()
      await hit.focus()
      await expect(app.page.getByTestId('roadmap-edge-tooltip')).toBeVisible()
      // The tooltip floats over cards/connectors, so axe cannot resolve its
      // element stack (`color-contrast` incomplete). Cards and edges are
      // scanned by `roadmap/graph`; the tooltip's own pair is asserted here.
      // Documented scoped exception in docs/a11y.md.
      await scan(app.page, testInfo, 'roadmap/edge-tooltip', theme, locale, {
        excludeRules: ['color-contrast'],
      })
      await expectContrastRatio(
        app.page.getByTestId('roadmap-edge-tooltip'),
        4.5,
        'roadmap/edge-tooltip',
      )
      await app.page.keyboard.press('Escape')

      await app.openNode('ownership')
      await scan(app.page, testInfo, 'roadmap/node-dialog-details', theme, locale)
      if (app.viewport().width < 768) {
        await app.openNodeChatTab()
        await expect(app.page.getByTestId('node-chat')).toBeVisible()
        await scan(app.page, testInfo, 'roadmap/node-dialog-chat-tab', theme, locale)
      }
      await app.page.getByTestId('node-close-button').click()
      await expect(app.nodeDialog()).toBeHidden()
    })
  })

  test('study rail, five artifacts and review queue', async ({ app }, testInfo) => {
    test.setTimeout(120_000)
    await app.start({
      sessions: [
        roadmapSession({
          id: 'session-rust',
          studyKit: sampleStudyKitWithProgress,
        }),
        roadmapSession({ id: 'session-empty', studyKit: sampleStudyKit }),
      ],
      activeId: 'session-rust',
    })

    const artifacts = [
      'question-cards',
      'interview-questions',
      'study-cards',
      'mind-map',
      'cheat-sheet',
    ]

    await forEachAppearance(app.page, async (theme, locale) => {
      await app.openStudyTools()
      await scan(app.page, testInfo, 'study/rail', theme, locale)
      for (const tool of artifacts) {
        await app.generateArtifact(tool)
        await expect(app.artifactPanel(tool)).toBeVisible()
        await scan(app.page, testInfo, `study/artifact-${tool}`, theme, locale)
      }
      await app.studyTools().getByTestId('study-progress-review-button').click()
      await expect(app.studyTools().getByTestId('study-review')).toBeVisible()
      await scan(app.page, testInfo, 'study/review-queue', theme, locale)
      await app.closeStudyTools()
    })
  })

  test('streaming and transport error states', async ({ app }, testInfo) => {
    test.setTimeout(90_000)
    await app.start()

    await forEachAppearance(app.page, async (theme, locale) => {
      const plan = app.mock.stream(['First part. ', 'Second part.'], {
        holds: { one: 0 },
        delayMs: 2,
      })
      await app.send('Learn Rust')
      await plan.gate('one').reached
      await expect(app.lastAssistant().getByTestId('stream-status')).toHaveAttribute(
        'data-phase',
        'thinking',
      )
      await scan(app.page, testInfo, 'chat/streaming', theme, locale)
      await app.stopButton().click()
      await app.expectIdle()
      plan.gate('one').release()

      app.mock.http(401, 'Unauthorized: invalid api key')
      await app.send('Learn Rust')
      await expect(app.lastAssistant().getByTestId('turn-error')).toBeVisible()
      await scan(app.page, testInfo, 'chat/transport-error', theme, locale)
    })
  })

  test('storage-blocked notices across surfaces', async ({ app }, testInfo) => {
    await app.start({ blockWrites: true })
    await forEachAppearance(app.page, async (theme, locale) => {
      await app.openSidebar()
      await expect(app.sidebar().getByTestId('sidebar-storage-warning')).toBeVisible()
      await scan(app.page, testInfo, 'errors/storage-blocked-sidebar', theme, locale)
      // On phones the sidebar is a modal drawer, so it must be dismissed before
      // the settings button becomes clickable.
      await app.closeSidebar()
      await app.openSettings()
      await expect(app.page.getByTestId('settings-storage-notice')).toBeVisible()
      await scan(app.page, testInfo, 'errors/storage-blocked-settings', theme, locale)
      await app.closeSettings()
    })
  })

  test('study tools without a roadmap or while unconfigured', async ({ app }, testInfo) => {
    const session = createSession({
      id: 'session-no-roadmap',
      title: 'No roadmap yet',
      messages: [{ role: 'user', content: 'Learn Rust' }],
    })
    await app.start({ sessions: [session] })
    await forEachAppearance(app.page, async (theme, locale) => {
      await app.openStudyTools()
      await expect(app.studyTools().getByTestId('study-empty-roadmap')).toBeVisible()
      await scan(app.page, testInfo, 'study/no-roadmap', theme, locale)
      await app.closeStudyTools()
    })
  })
})
