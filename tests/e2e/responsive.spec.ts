/**
 * Responsive matrix, long-content containment, touch targets and safe areas.
 *
 * The matrix exercises 320px phones through 1440px desktops, landscape phones
 * and a 200%-zoom narrow CSS viewport. Assertions stay behaviour/geometry based:
 * no page-level horizontal scroll, dialogs fit and scroll internally, the
 * composer stays reachable at short heights, long/PT-BR/dark content wraps
 * without overflow, and compact controls reach 44px on touch layouts.
 */
import type { Locator, Page } from '@playwright/test'
import { expect, test, roadmapSession } from './support/app'
import type { Roadmap } from '@/types/roadmap'
import { sampleRoadmap, sampleStudyKitWithProgress } from '@tests/unit/fixtures'

interface Box {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

interface Viewport {
  name: string
  width: number
  height: number
}

const MATRIX: Viewport[] = [
  { name: '320x568', width: 320, height: 568 },
  { name: '375x667', width: 375, height: 667 },
  { name: '430x932', width: 430, height: 932 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1024x768', width: 1024, height: 768 },
  { name: '1280x800', width: 1280, height: 800 },
  { name: '1440x900', width: 1440, height: 900 },
  { name: 'landscape-844x390', width: 844, height: 390 },
  { name: 'zoom-200-640x400', width: 640, height: 400 },
]

async function box(locator: Locator): Promise<Box> {
  const rect = await locator.evaluate((element) => {
    const { left, top, right, bottom, width, height } = element.getBoundingClientRect()
    return { left, top, right, bottom, width, height }
  })
  return rect
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    root: document.getElementById('root')?.scrollWidth ?? 0,
    inner: window.innerWidth,
  }))
  expect(metrics.doc, 'document scrollWidth').toBeLessThanOrEqual(metrics.inner)
  expect(metrics.body, 'body scrollWidth').toBeLessThanOrEqual(metrics.inner)
  expect(metrics.root, 'root scrollWidth').toBeLessThanOrEqual(metrics.inner)
}

async function expectInsideViewport(
  locator: Locator,
  viewport: { width: number; height: number },
  label: string,
): Promise<Box> {
  const rect = await box(locator)
  expect(rect.width, `${label} width`).toBeGreaterThan(0)
  expect(rect.height, `${label} height`).toBeGreaterThan(0)
  expect(rect.left, `${label} left`).toBeGreaterThanOrEqual(-0.5)
  expect(rect.top, `${label} top`).toBeGreaterThanOrEqual(-0.5)
  expect(rect.right, `${label} right`).toBeLessThanOrEqual(viewport.width + 0.5)
  expect(rect.bottom, `${label} bottom`).toBeLessThanOrEqual(viewport.height + 0.5)
  return rect
}

async function expectHorizontallyInsideViewport(
  locator: Locator,
  viewport: { width: number },
  label: string,
): Promise<Box> {
  const rect = await box(locator)
  expect(rect.width, `${label} width`).toBeGreaterThan(0)
  expect(rect.height, `${label} height`).toBeGreaterThan(0)
  expect(rect.left, `${label} left`).toBeGreaterThanOrEqual(-0.5)
  expect(rect.right, `${label} right`).toBeLessThanOrEqual(viewport.width + 0.5)
  return rect
}

async function expectTouchTarget(locator: Locator, label: string): Promise<void> {
  await expect(locator, label).toBeVisible()
  const rect = await box(locator)
  expect(rect.height, `${label} height`).toBeGreaterThanOrEqual(43.5)
  expect(rect.width, `${label} width`).toBeGreaterThanOrEqual(43.5)
}

async function expectNoNodeOverflow(locator: Locator, label: string): Promise<void> {
  const overflow = await locator.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }))
  expect(overflow.scrollWidth, `${label} scrollWidth`).toBeLessThanOrEqual(
    overflow.clientWidth + 1,
  )
}

function longRoadmap(): Roadmap {
  const longToken = 'SuperLongUnbrokenRoadmapTitle'.repeat(4)
  const longSummary = `${longToken} https://example.com/${'a'.repeat(140)} ${longToken}`
  return {
    ...sampleRoadmap,
    title: longToken,
    topic: `Rust ${longToken}`,
    summary: longSummary,
    nodes: sampleRoadmap.nodes.map((node, index) =>
      index === 0
        ? {
            ...node,
            title: longToken,
            summary: `${longSummary} ${longToken} ${longSummary}`,
            duration: `2 horas ${longToken}`,
            resources: [
              {
                title: longToken,
                url: `https://example.com/${'b'.repeat(160)}`,
              },
              { title: longSummary },
            ],
          }
        : node,
    ),
  }
}

test.describe('responsive layout', () => {
  test('keeps the shell scroll-free and composer reachable across the matrix', async ({
    app,
  }) => {
    const page = app.page
    await page.setViewportSize({ width: 320, height: 568 })
    await app.start({ sessions: [roadmapSession({ studyKit: sampleStudyKitWithProgress })] })

    for (const viewport of MATRIX) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await expect(page.getByTestId('header-app-title')).toBeVisible()
      await expectNoHorizontalOverflow(page)

      for (const testId of [
        'header-sidebar-toggle-button',
        'header-language-trigger',
        'header-theme-trigger',
        'header-study-tools-toggle-button',
        'header-settings-button',
      ]) {
        const control = page.getByTestId(testId)
        if (!(await control.isVisible())) continue
        const rect = await expectInsideViewport(control, viewport, `${viewport.name} ${testId}`)
        expect(rect.height, `${viewport.name} ${testId} touch height`).toBeGreaterThanOrEqual(44)
      }

      await expectNoNodeOverflow(page.locator('footer > div').first(), `${viewport.name} footer`)

      const composer = page.getByTestId('composer-input')
      await expect(composer).toBeVisible()
      const composerBox = await expectInsideViewport(composer, viewport, `${viewport.name} composer`)
      expect(composerBox.height, `${viewport.name} composer height`).toBeGreaterThan(0)

      const send = page.getByTestId('composer-send-button')
      const sendBox = await expectInsideViewport(send, viewport, `${viewport.name} send`)
      expect(sendBox.width).toBeGreaterThanOrEqual(44)
      expect(sendBox.height).toBeGreaterThanOrEqual(44)

      for (const option of await page.getByTestId('composer-step-size-option').all()) {
        await expectInsideViewport(option, viewport, `${viewport.name} step-size option`)
      }

      const transcript = await box(page.getByTestId('chat-transcript'))
      expect(transcript.height, `${viewport.name} transcript height`).toBeGreaterThan(0)

      const graph = app.graph()
      await expect(graph).toBeVisible()
      await expectHorizontallyInsideViewport(graph, viewport, `${viewport.name} graph`)

      // The graph may be wider than its wrapper, but that scroll stays inside
      // the graph's own horizontal wrapper.
      const scrollWrapper = graph.getByTestId('roadmap-scroll')
      const overflowX = await scrollWrapper.evaluate(
        (element) => getComputedStyle(element).overflowX,
      )
      expect(overflowX).toBe('auto')
    }
  })

  test('contains long PT-BR content in dark mode at 320px without overflow', async ({
    app,
  }) => {
    const page = app.page
    const viewport = { width: 320, height: 568 }
    const roadmap = longRoadmap()
    const longTitle = 'Sessão com um título extremamente longo'.repeat(4)
    const longPrompt = `Quero aprender Rust https://example.com/${'d'.repeat(160)}`
    await page.setViewportSize(viewport)
    await app.start({
      locale: 'pt-BR',
      theme: 'dark',
      sessions: [
        roadmapSession({
          title: longTitle,
          prompt: longPrompt,
          roadmap,
        }),
      ],
    })

    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR')
    await expect(page.locator('html')).toHaveClass(/\bdark\b/)
    await expectNoHorizontalOverflow(page)

    for (const message of await page.getByTestId('chat-message').all()) {
      await expectHorizontallyInsideViewport(message, viewport, 'chat message')
      await expectNoNodeOverflow(message, 'chat message')
    }

    const graph = app.graph()
    await expectHorizontallyInsideViewport(graph, viewport, 'long roadmap graph')
    await expectNoNodeOverflow(graph.locator('h2'), 'long roadmap title')
    await expectNoNodeOverflow(graph.locator('h2 + p'), 'long roadmap caption')
    await expectNoNodeOverflow(graph.locator('h2 + p + p'), 'long roadmap summary')
    const scrollWrapper = graph.getByTestId('roadmap-scroll')
    const scrollMetrics = await scrollWrapper.evaluate((element) => ({
      overflowX: getComputedStyle(element).overflowX,
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }))
    expect(scrollMetrics.overflowX).toBe('auto')
    expect(scrollMetrics.scrollWidth).toBeGreaterThanOrEqual(scrollMetrics.clientWidth)

    expect(await page.evaluate(() => window.scrollX)).toBe(0)

    const jpeg = page.getByTestId('roadmap-export-jpeg-button')
    const pdf = page.getByTestId('roadmap-export-pdf-button')
    await expectTouchTarget(jpeg, 'export jpeg')
    await expectTouchTarget(pdf, 'export pdf')
    await expectHorizontallyInsideViewport(jpeg, viewport, 'export jpeg viewport')
    await expectHorizontallyInsideViewport(pdf, viewport, 'export pdf viewport')

    // Node dialog becomes a bottom sheet, wraps its long details and scrolls.
    await app.openNode('rust-basics')
    const dialog = app.nodeDialog()
    await expect(dialog).toHaveAttribute('data-mode', 'drawer')
    await expect(dialog).toHaveAttribute('data-side', 'bottom')
    const dialogBox = await expectInsideViewport(dialog, viewport, 'node dialog')
    expect(dialogBox.width).toBeLessThanOrEqual(viewport.width + 0.5)
    expect(dialogBox.height).toBeLessThanOrEqual(viewport.height * 0.9 + 1)
    await expectTouchTarget(dialog.getByTestId('node-close-button'), 'node close')
    await expectTouchTarget(dialog.getByTestId('node-details-tab'), 'node details tab')
    await expectTouchTarget(dialog.getByTestId('node-chat-tab'), 'node chat tab')

    const details = dialog.getByTestId('node-details-panel')
    await expectNoNodeOverflow(details, 'node details panel')
    await expectNoNodeOverflow(details.locator('p').first(), 'node summary')
    const detailsScroll = await details.evaluate((element) => ({
      overflowY: getComputedStyle(element).overflowY,
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
    }))
    expect(['auto', 'scroll']).toContain(detailsScroll.overflowY)
    expect(detailsScroll.scrollHeight).toBeGreaterThan(detailsScroll.clientHeight)

    await dialog.getByTestId('node-chat-tab').click()
    const nodeChat = app.nodeChat()
    await expect(nodeChat).toBeVisible()
    await expectNoHorizontalOverflow(page)
    await expectTouchTarget(nodeChat.getByTestId('node-chat-send-button'), 'node send')
    await expectInsideViewport(
      nodeChat.getByTestId('node-chat-input'),
      viewport,
      'node composer input',
    )
    await expectTouchTarget(nodeChat.getByTestId('node-chat-starter-button').first(), 'node starter')
    await dialog.getByTestId('node-close-button').click()
    await expect(dialog).toBeHidden()

    // Settings bottom sheet fits and scrolls internally.
    await app.openSettings()
    const settings = app.settingsDialog()
    await expect(settings).toHaveAttribute('data-mode', 'drawer')
    await expect(settings).toHaveAttribute('data-side', 'bottom')
    const settingsBox = await expectInsideViewport(settings, viewport, 'settings sheet')
    expect(settingsBox.height).toBeLessThanOrEqual(viewport.height * 0.9 + 1)
    await expectTouchTarget(settings.getByTestId('settings-close-button'), 'settings close')
    await expectTouchTarget(settings.getByTestId('settings-provider-select'), 'provider select')
    await expectTouchTarget(settings.getByTestId('settings-clear-key-button'), 'clear key')
    await expectTouchTarget(settings.getByTestId('settings-test-button'), 'test settings')
    await expectTouchTarget(settings.getByTestId('settings-save-button'), 'save settings')
    await expectNoNodeOverflow(
      settings.getByTestId('settings-masked-key'),
      'masked key',
    )
    await app.closeSettings()
  })

  test('keeps composer and dialog controls usable in landscape and short heights', async ({
    app,
  }) => {
    const page = app.page
    for (const viewport of [
      { name: 'landscape 667x375', width: 667, height: 375 },
      { name: 'landscape 844x390', width: 844, height: 390 },
    ]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      if (viewport.width === 667) {
        await app.start({ sessions: [roadmapSession({ studyKit: sampleStudyKitWithProgress })] })
      }
      await expectNoHorizontalOverflow(page)
      await expectInsideViewport(
        page.getByTestId('composer-input'),
        viewport,
        `${viewport.name} composer`,
      )
      await expectInsideViewport(
        page.getByTestId('composer-send-button'),
        viewport,
        `${viewport.name} send`,
      )

      await app.openNode('rust-basics')
      const dialog = app.nodeDialog()
      const dialogBox = await expectInsideViewport(dialog, viewport, `${viewport.name} dialog`)
      expect(dialogBox.height).toBeLessThanOrEqual(viewport.height + 0.5)

      if (viewport.width < 768) {
        await expect(dialog).toHaveAttribute('data-mode', 'drawer')
        await app.openNodeChatTab()
        await expectTouchTarget(dialog.getByTestId('node-chat-tab'), 'landscape chat tab')
      } else {
        await expect(dialog).toHaveAttribute('data-mode', 'modal')
      }

      await expectInsideViewport(
        app.nodeChat().getByTestId('node-chat-input'),
        viewport,
        `${viewport.name} node composer`,
      )
      await expectTouchTarget(
        app.nodeChat().getByTestId('node-chat-send-button'),
        `${viewport.name} node send`,
      )
      const nodeTranscript = await box(app.nodeChat().getByTestId('node-chat-transcript'))
      expect(nodeTranscript.height, `${viewport.name} node transcript`).toBeGreaterThan(0)
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()

      await app.openSettings()
      const settings = app.settingsDialog()
      const sheetBox = await expectInsideViewport(settings, viewport, `${viewport.name} settings`)
      expect(sheetBox.height).toBeLessThanOrEqual(viewport.height + 0.5)
      const expectedMode = viewport.width < 768 ? 'drawer' : 'modal'
      await expect(settings).toHaveAttribute('data-mode', expectedMode)
      const scrollBody = await settings.evaluate((element) => {
        const body = element.querySelector('[data-dialog-content] > div:last-child')
        if (!body) return null
        return {
          overflowY: getComputedStyle(body).overflowY,
          scrollHeight: body.scrollHeight,
          clientHeight: body.clientHeight,
        }
      })
      expect(scrollBody).not.toBeNull()
      expect(['auto', 'scroll']).toContain(scrollBody?.overflowY)
      expect(scrollBody?.scrollHeight ?? 0).toBeGreaterThan(scrollBody?.clientHeight ?? 0)
      await settings.evaluate((element) => {
        const body = element.querySelector<HTMLElement>(
          '[data-dialog-content] > div:last-child',
        )
        if (body) body.scrollTop = body.scrollHeight
      })
      await expectInsideViewport(
        settings.getByTestId('settings-save-button'),
        viewport,
        `${viewport.name} save after scroll`,
      )
      await page.keyboard.press('Escape')
      await expect(settings).toBeHidden()
    }
  })

  test('meets 44px touch targets across header, sidebar, dialogs and study artifacts', async ({
    app,
  }) => {
    const page = app.page
    const viewport = { width: 390, height: 844 }
    await page.setViewportSize(viewport)
    await app.start({
      sessions: [
        roadmapSession({
          title: 'A deliberately long session title for narrow viewports',
          studyKit: sampleStudyKitWithProgress,
        }),
      ],
    })
    await expectNoHorizontalOverflow(page)

    for (const testId of [
      'header-sidebar-toggle-button',
      'header-language-trigger',
      'header-theme-trigger',
      'header-study-tools-toggle-button',
      'header-settings-button',
      'composer-send-button',
    ]) {
      await expectTouchTarget(page.getByTestId(testId), testId)
    }
    for (const option of await page.getByTestId('composer-step-size-option').all()) {
      await expectTouchTarget(option, 'step-size chip')
      await expectInsideViewport(option, viewport, 'step-size chip')
    }

    // Left session drawer and its confirm buttons.
    await app.openSidebar()
    await expectTouchTarget(app.sidebar().getByTestId('sidebar-new-session-button'), 'new session')
    await expectTouchTarget(app.sessionSelect('session-rust'), 'session row')
    await expectTouchTarget(
      app.sessionItem('session-rust').getByTestId('sidebar-session-menu-trigger'),
      'session menu trigger',
    )
    await app.askDeleteSession('session-rust')
    await expectTouchTarget(
      app.sessionItem('session-rust').getByTestId('sidebar-delete-cancel-button'),
      'delete cancel',
    )
    await expectTouchTarget(
      app.sessionItem('session-rust').getByTestId('sidebar-delete-confirm-button'),
      'delete confirm',
    )
    await app.sessionItem('session-rust').getByTestId('sidebar-delete-cancel-button').click()
    await app.closeSidebar()

    // Node dialog close, tabs, starter prompts and composer.
    await app.openNode('rust-basics')
    const dialog = app.nodeDialog()
    await expectTouchTarget(dialog.getByTestId('node-close-button'), 'node close')
    await expectTouchTarget(dialog.getByTestId('node-details-tab'), 'node details tab')
    await expectTouchTarget(dialog.getByTestId('node-chat-tab'), 'node chat tab')
    await dialog.getByTestId('node-chat-tab').click()
    await expectTouchTarget(
      app.nodeChat().getByTestId('node-chat-send-button'),
      'node send',
    )
    for (const starter of await app.nodeChat().getByTestId('node-chat-starter-button').all()) {
      await expectTouchTarget(starter, 'node starter')
    }
    await expectTouchTarget(app.nodeChat().getByTestId('node-chat-input'), 'node input')
    await dialog.getByTestId('node-close-button').click()
    await expect(dialog).toBeHidden()

    // Right study drawer and every artifact control.
    await app.openStudyTools()
    const study = app.studyTools()
    await expectTouchTarget(study.getByTestId('study-close-button'), 'study close')
    for (const tool of await study.getByTestId('study-tool-button').all()) {
      await expectTouchTarget(tool, 'study tool row')
    }
    await expectTouchTarget(
      study.getByTestId('study-progress-review-button'),
      'study review action',
    )
    await study.getByTestId('study-progress-review-button').click()
    for (const practice of await study.getByTestId('study-review-practice-button').all()) {
      await expectTouchTarget(practice, 'review practice')
    }

    await app.studyTool('question-cards').click()
    let panel = app.artifactPanel('question-cards')
    await expect(panel.getByTestId('study-regenerate-button')).toBeVisible()
    await expectTouchTarget(panel.getByTestId('study-regenerate-button'), 'regenerate')
    await panel.getByTestId('study-regenerate-button').click()
    const confirm = panel.getByTestId('study-regenerate-confirm-dialog')
    await expectTouchTarget(confirm.getByTestId('study-regenerate-cancel-button'), 'regen cancel')
    await expectTouchTarget(confirm.getByTestId('study-regenerate-confirm-button'), 'regen confirm')
    await confirm.getByTestId('study-regenerate-cancel-button').click()
    await expectTouchTarget(panel.getByTestId('question-check-button'), 'question check')
    await expectTouchTarget(panel.getByTestId('question-reveal-button'), 'question reveal')
    await expectTouchTarget(panel.getByTestId('question-reset-button'), 'question reset')
    await expectTouchTarget(panel.getByTestId('question-feedback-button'), 'question feedback')
    await expectTouchTarget(panel.getByTestId('question-prev-button'), 'question prev')
    await expectTouchTarget(panel.getByTestId('question-next-button'), 'question next')
    await expectTouchTarget(panel.getByTestId('question-answer-input'), 'question input')
    await panel.getByTestId('question-next-button').click()
    await expectTouchTarget(panel.getByTestId('question-choice').first(), 'question choice')

    await app.studyTool('interview-questions').click()
    panel = app.artifactPanel('interview-questions')
    await expectTouchTarget(panel.getByTestId('interview-reveal-button').first(), 'interview reveal')
    await expectTouchTarget(
      panel.getByTestId('interview-confident-button').first(),
      'interview confident',
    )
    await expectTouchTarget(panel.getByTestId('interview-review-button').first(), 'interview review')

    await app.studyTool('study-cards').click()
    panel = app.artifactPanel('study-cards')
    for (const testId of [
      'study-card-shuffle-button',
      'study-card-prev-button',
      'study-card-next-button',
      'study-card-known-button',
      'study-card-review-button',
    ]) {
      await expectTouchTarget(panel.getByTestId(testId), testId)
    }

    await app.studyTool('mind-map').click()
    panel = app.artifactPanel('mind-map')
    for (const row of await panel.getByTestId('mind-map-node').all()) {
      await expectTouchTarget(row, 'mind-map row')
    }

    await app.studyTool('cheat-sheet').click()
    panel = app.artifactPanel('cheat-sheet')
    await expect(panel.getByTestId('cheat-sheet')).toBeVisible()
    await expectNoNodeOverflow(panel, 'cheat sheet panel')
    await app.closeStudyTools()

    // Settings sheet controls, including the cross-tab dismiss action.
    await app.openSettings()
    const settings = app.settingsDialog()
    await expectTouchTarget(settings.getByTestId('settings-close-button'), 'settings close')
    await expectTouchTarget(settings.getByTestId('settings-provider-select'), 'provider select')
    await expectTouchTarget(settings.getByTestId('settings-clear-key-button'), 'clear key')
    await expectTouchTarget(settings.getByTestId('settings-test-button'), 'test settings')
    await expectTouchTarget(settings.getByTestId('settings-save-button'), 'save settings')
    await page.evaluate(() => {
      const key = 'roadmap.llm.settings.v1'
      const value = JSON.stringify({
        version: 1,
        providerId: 'openai',
        apiKey: 'sk-e2e',
        baseUrl: window.location.origin,
        model: 'gpt-4o-mini-changed',
      })
      localStorage.setItem(key, value)
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: value }))
    })
    const notice = settings.getByTestId('settings-external-update-notice')
    await expect(notice).toBeVisible()
    await expectTouchTarget(settings.getByTestId('settings-dismiss-update-button'), 'dismiss update')
    await app.closeSettings()
  })

  test('applies viewport-fit and safe-area insets to the shell and drawers', async ({ app }) => {
    const page = app.page
    const viewport = { width: 390, height: 844 }
    await page.setViewportSize(viewport)
    await app.start({ sessions: [roadmapSession()] })

    const viewportMeta = await page
      .locator('meta[name="viewport"]')
      .getAttribute('content')
    expect(viewportMeta).toContain('viewport-fit=cover')
    expect(viewportMeta).toContain('width=device-width')
    expect(viewportMeta).toContain('initial-scale=1')

    await page.evaluate(() => {
      const root = document.documentElement
      root.style.setProperty('--safe-area-top', '24px')
      root.style.setProperty('--safe-area-right', '30px')
      root.style.setProperty('--safe-area-bottom', '20px')
      root.style.setProperty('--safe-area-left', '30px')
    })

    const headerPadding = await page.locator('header').first().evaluate((element) => {
      const style = getComputedStyle(element)
      return {
        top: parseFloat(style.paddingTop),
        left: parseFloat(style.paddingLeft),
        right: parseFloat(style.paddingRight),
      }
    })
    expect(headerPadding.top).toBeGreaterThanOrEqual(40)
    expect(headerPadding.left).toBeGreaterThanOrEqual(30)
    expect(headerPadding.right).toBeGreaterThanOrEqual(30)

    const footerPadding = await page
      .locator('footer > div')
      .first()
      .evaluate((element) => {
        const style = getComputedStyle(element)
        return {
          bottom: parseFloat(style.paddingBottom),
          left: parseFloat(style.paddingLeft),
          right: parseFloat(style.paddingRight),
        }
      })
    expect(footerPadding.bottom).toBeGreaterThanOrEqual(32)
    expect(footerPadding.left).toBeGreaterThanOrEqual(30)
    expect(footerPadding.right).toBeGreaterThanOrEqual(30)

    await app.openSettings()
    const settingsPadding = await app
      .settingsDialog()
      .evaluate((element) => {
        const style = getComputedStyle(element)
        return {
          bottom: parseFloat(style.paddingBottom),
          left: parseFloat(style.paddingLeft),
          right: parseFloat(style.paddingRight),
        }
      })
    expect(settingsPadding.bottom).toBeGreaterThanOrEqual(20)
    expect(settingsPadding.left).toBeGreaterThanOrEqual(30)
    expect(settingsPadding.right).toBeGreaterThanOrEqual(30)
    await app.closeSettings()

    await app.openSidebar()
    const sidebarPadding = await page
      .getByTestId('sidebar-drawer')
      .evaluate((element) => {
        const style = getComputedStyle(element)
        return {
          top: parseFloat(style.paddingTop),
          bottom: parseFloat(style.paddingBottom),
          left: parseFloat(style.paddingLeft),
        }
      })
    expect(sidebarPadding.top).toBeGreaterThanOrEqual(24)
    expect(sidebarPadding.bottom).toBeGreaterThanOrEqual(20)
    expect(sidebarPadding.left).toBeGreaterThanOrEqual(30)
    await app.closeSidebar()

    await app.openStudyTools()
    const studyPadding = await page
      .getByTestId('study-drawer')
      .evaluate((element) => {
        const style = getComputedStyle(element)
        return {
          top: parseFloat(style.paddingTop),
          bottom: parseFloat(style.paddingBottom),
          right: parseFloat(style.paddingRight),
        }
      })
    expect(studyPadding.top).toBeGreaterThanOrEqual(24)
    expect(studyPadding.bottom).toBeGreaterThanOrEqual(20)
    expect(studyPadding.right).toBeGreaterThanOrEqual(30)
  })
})
