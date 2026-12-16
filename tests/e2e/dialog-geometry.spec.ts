/**
 * BaseDialog responsive geometry.
 *
 * jsdom has no layout engine, so viewport anchoring of native modal drawers
 * (left sidebar, right study tools, bottom sheets) is asserted here against
 * real `getBoundingClientRect()` boxes, including resizing across the
 * breakpoint while a dialog is open and the dark theme surface.
 */
import type { Locator } from '@playwright/test'
import { expect, test, roadmapSession } from './support/app'

interface DialogGeometry {
  x: number
  y: number
  width: number
  height: number
  right: number
  bottom: number
  mode: string | null
  side: string | null
  backgroundColor: string
}

async function measure(locator: Locator): Promise<DialogGeometry> {
  return locator.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    return {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      right: rect.right,
      bottom: rect.bottom,
      mode: element.getAttribute('data-mode'),
      side: element.getAttribute('data-side'),
      backgroundColor: style.backgroundColor,
    }
  })
}

function expectNear(actual: number, expected: number, tolerance = 1): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance)
}

test.describe('BaseDialog geometry', () => {
  test('anchors left, right and bottom drawers to the viewport on mobile', async ({
    app,
  }) => {
    await app.page.setViewportSize({ width: 390, height: 844 })
    await app.start({ sessions: [roadmapSession()] })

    await app.page.getByTestId('header-sidebar-toggle-button').click()
    const sidebar = await measure(app.page.getByTestId('sidebar-drawer'))
    expect(sidebar.mode).toBe('drawer')
    expect(sidebar.side).toBe('left')
    expectNear(sidebar.x, 0)
    expectNear(sidebar.y, 0)
    expectNear(sidebar.height, 844)
    expectNear(sidebar.bottom, 844)
    expect(sidebar.width).toBeLessThanOrEqual(390)
    expectNear(sidebar.right, sidebar.width)
    await app.page.keyboard.press('Escape')

    await app.page.getByTestId('header-study-tools-toggle-button').click()
    const study = await measure(app.page.getByTestId('study-drawer'))
    expect(study.mode).toBe('drawer')
    expect(study.side).toBe('right')
    expectNear(study.right, 390)
    expectNear(study.x, 390 - study.width)
    expectNear(study.y, 0)
    expectNear(study.height, 844)
    expectNear(study.bottom, 844)
    await app.page.keyboard.press('Escape')

    await app.openSettings()
    const settings = await measure(app.settingsDialog())
    expect(settings.mode).toBe('drawer')
    expect(settings.side).toBe('bottom')
    expectNear(settings.x, 0)
    expectNear(settings.width, 390)
    expectNear(settings.bottom, 844)
    expectNear(settings.y, 844 - settings.height)
    // The sheet is bottom-anchored and capped at 90dvh, never full height.
    expect(settings.height).toBeGreaterThan(0)
    expect(settings.height).toBeLessThanOrEqual(844 * 0.9 + 1)
  })

  test('anchors the study tools right drawer on tablet widths below lg', async ({
    app,
  }) => {
    await app.page.setViewportSize({ width: 900, height: 800 })
    await app.start({ sessions: [roadmapSession()] })

    await app.page.getByTestId('header-study-tools-toggle-button').click()
    const study = await measure(app.page.getByTestId('study-drawer'))
    expect(study.mode).toBe('drawer')
    expect(study.side).toBe('right')
    expectNear(study.right, 900)
    expectNear(study.x, 900 - study.width)
    expectNear(study.y, 0)
    expectNear(study.height, 800)
    expectNear(study.bottom, 800)
  })

  test('switches between centered modal and bottom sheet while resizing open', async ({
    app,
  }) => {
    await app.page.setViewportSize({ width: 1280, height: 800 })
    await app.start({ sessions: [roadmapSession()] })
    await app.openSettings()

    const dialog = app.settingsDialog()
    let geometry = await measure(dialog)
    expect(geometry.mode).toBe('modal')
    expect(geometry.side).toBeNull()
    expectNear(geometry.x, (1280 - geometry.width) / 2)
    expectNear(geometry.y, (800 - geometry.height) / 2)

    await app.page.setViewportSize({ width: 390, height: 844 })
    await expect(dialog).toHaveAttribute('data-mode', 'drawer')
    await expect(dialog).toHaveAttribute('data-side', 'bottom')
    geometry = await measure(dialog)
    expectNear(geometry.x, 0)
    expectNear(geometry.width, 390)
    expectNear(geometry.bottom, 844)
    expectNear(geometry.y, 844 - geometry.height)

    await app.page.setViewportSize({ width: 1280, height: 800 })
    await expect(dialog).toHaveAttribute('data-mode', 'modal')
    geometry = await measure(dialog)
    expectNear(geometry.x, (1280 - geometry.width) / 2)
    expectNear(geometry.y, (800 - geometry.height) / 2)
  })

  test('clicking a centered modal backdrop closes it and restores trigger focus', async ({
    app,
  }) => {
    await app.page.setViewportSize({ width: 1280, height: 800 })
    await app.start({ sessions: [roadmapSession()] })

    const trigger = app.page.getByTestId('header-settings-button')
    await trigger.click()
    const dialog = app.settingsDialog()
    await expect(dialog).toBeVisible()
    await expect(dialog).toHaveAttribute('data-mode', 'modal')

    // The backdrop is outside the dialog's centered box: a corner click lands
    // on the native ::backdrop, whose event target is the dialog element.
    const box = await dialog.boundingBox()
    expect(box).not.toBeNull()
    expect(box?.x ?? 0).toBeGreaterThan(8)
    expect(box?.y ?? 0).toBeGreaterThan(8)
    await app.page.mouse.click(4, 4)

    await expect(dialog).toBeHidden()
    await expect(trigger).toBeFocused()
  })

  test('preserves drawer anchoring and dark surfaces in dark mode', async ({ app }) => {
    await app.page.setViewportSize({ width: 390, height: 844 })
    await app.start({ sessions: [roadmapSession()], theme: 'dark' })
    await expect(app.page.locator('html')).toHaveClass(/\bdark\b/)

    await app.openSettings()
    const settings = await measure(app.settingsDialog())
    expect(settings.mode).toBe('drawer')
    expect(settings.side).toBe('bottom')
    expectNear(settings.bottom, 844)
    expectNear(settings.y, 844 - settings.height)
    // --surface-raised in dark mode (#111827).
    expect(settings.backgroundColor).toBe('rgb(17, 24, 39)')
    await app.page.keyboard.press('Escape')

    await app.page.getByTestId('header-study-tools-toggle-button').click()
    const study = await measure(app.page.getByTestId('study-drawer'))
    expect(study.mode).toBe('drawer')
    expect(study.side).toBe('right')
    expectNear(study.right, 390)
    expect(study.backgroundColor).toBe('rgb(17, 24, 39)')
  })
})
