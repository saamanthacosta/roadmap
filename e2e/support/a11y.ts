/**
 * axe-core accessibility gate for the Playwright (browser) lane.
 *
 * `@axe-core/playwright` runs the same WCAG 2.0/2.1/2.2 A + AA tags as the
 * jsdom helper, but with a real layout, so `color-contrast` is evaluated here
 * (jsdom reports it as `incomplete`). Every scan:
 *
 * - waits for fonts and two animation frames so layout/animations are settled;
 * - attaches the raw axe results to the Playwright report;
 * - writes one JSON file per scan under `test-results/a11y/` (the input
 *   ROADMAP-43 aggregates; Playwright's own artifacts live in
 *   `test-results/playwright/` so they never delete these files);
 * - asserts zero violations and zero unresolved `color-contrast` samples, and
 *   exits non-zero with rule id + affected nodes.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { Result } from 'axe-core'
import type { Locale } from '../../src/lib/i18n/locale'
import type { ThemeMode } from '../../src/lib/theme/theme'

/** WCAG 2.0/2.1/2.2 A + AA rule tags (mirrors `src/test/a11y.ts`). */
export const A11Y_TAGS = [
  'wcag2a',
  'wcag2aa',
  'wcag21a',
  'wcag21aa',
  'wcag22aa',
]

export type A11yTheme = Extract<ThemeMode, 'light' | 'dark'>

export interface E2eA11yOptions {
  /** Matrix row this scan proves, e.g. `app/empty-state`. */
  name: string
  /** Theme currently rendered on `<html>`. */
  theme: A11yTheme
  /** Locale currently rendered on `<html lang>`. */
  locale: Locale
  /**
   * Restrict the scan to a subtree. Used by rows whose state (an open header
   * menu) covers page text the scan cannot evaluate; the covered surface is
   * checked by its own row with the menu closed.
   */
  include?: string | string[]
  /**
   * Documented, scoped rule exclusion. Requires an entry in docs/a11y.md with
   * issue link, reason and expiry; never use this for a global disable.
   */
  excludeRules?: string[]
}

interface A11yRecord {
  name: string
  lane: 'e2e'
  project: string
  theme: A11yTheme
  locale: Locale
  pass: boolean
  violationCount: number
  incompleteCount: number
  /** `color-contrast` nodes axe could not evaluate; must be zero. */
  contrastIncomplete: number
  violations: Array<{
    id: string
    impact: string | null
    help: string
    helpUrl: string
    nodes: Array<{ target: string[]; html: string; failureSummary: string }>
  }>
  incomplete: Array<{ id: string; impact: string | null; nodes: number }>
  generatedAt: string
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function formatRule(rule: Result): string {
  const nodes = rule.nodes
    .map(
      (node) =>
        `    - ${node.target.map(String).join(' ')}: ${node.html}\n      ${
          node.failureSummary ?? ''
        }`,
    )
    .join('\n')
  return `  [${rule.impact ?? 'unknown'}] ${rule.id}: ${rule.help}\n    ${rule.helpUrl}\n${nodes}`
}

/** Let fonts load, animations settle and two animation frames elapse. */
export async function waitForStableA11yLayout(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready
    // Drawers, tooltips and artifact panels animate in. Sampling an
    // intermediate frame makes `color-contrast` flaky, so wait for every
    // running animation/transition to finish (infinite ones are capped).
    const animations = document.getAnimations()
    await Promise.race([
      Promise.allSettled(animations.map((animation) => animation.finished)),
      new Promise((resolve) => window.setTimeout(resolve, 1_000)),
    ])
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    )
  })
}

/** Parse `rgb()` / `rgba()` into sRGB channels; alpha defaults to 1. */
function parseColor(value: string): { r: number; g: number; b: number; a: number } {
  const match = value.match(/rgba?\(([^)]+)\)/)
  if (!match) throw new Error(`Unsupported color: ${value}`)
  const [r, g, b, a = '1'] = match[1].split(',').map((part) => part.trim())
  return { r: Number(r), g: Number(g), b: Number(b), a: Number(a) }
}

/** WCAG 2.x relative luminance of an opaque sRGB color. */
function luminance({ r, g, b }: { r: number; g: number; b: number }): number {
  const channel = (value: number) => {
    const v = value / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

/**
 * Assert the WCAG contrast ratio of an element's own computed text/background
 * colors. Used only where axe cannot resolve the sample itself (a floating
 * tooltip over the graph); every such row is listed as a scoped exception in
 * `docs/a11y.md`.
 */
export async function expectContrastRatio(
  locator: Locator,
  minimum = 4.5,
  label = 'element',
): Promise<void> {
  await expect(locator).toBeVisible()
  const colors = await locator.evaluate((element) => {
    const style = window.getComputedStyle(element)
    return { color: style.color, background: style.backgroundColor }
  })
  const fg = parseColor(colors.color)
  const bg = parseColor(colors.background)
  if (bg.a !== 1) {
    throw new Error(`${label}: background ${colors.background} is not opaque, cannot compute contrast`)
  }
  // Composite a translucent foreground (e.g. opacity) over the background.
  const blended = {
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
  }
  const lighter = Math.max(luminance(blended), luminance(bg))
  const darker = Math.min(luminance(blended), luminance(bg))
  const ratio = (lighter + 0.05) / (darker + 0.05)
  expect(
    ratio,
    `${label}: ${colors.color} on ${colors.background} is ${ratio.toFixed(2)}:1 (minimum ${minimum}:1)`,
  ).toBeGreaterThanOrEqual(minimum)
}

/** Run the WCAG gate for one rendered state, persist the result and assert. */
export async function expectNoA11yViolations(
  page: Page,
  testInfo: TestInfo,
  options: E2eA11yOptions,
): Promise<void> {
  await waitForStableA11yLayout(page)

  let builder = new AxeBuilder({ page }).withTags([...A11Y_TAGS])
  if (options.include) builder = builder.include(options.include)
  for (const rule of options.excludeRules ?? []) builder = builder.disableRules([rule])
  const results = await builder.analyze()

  // jsdom has no layout, but the browser does: an unresolved contrast sample
  // here means axe could not see the real background (overlap, gradient,
  // transparency). That is a gate failure, not a pass.
  const contrastIncomplete = results.incomplete.filter((rule) => rule.id === 'color-contrast')

  const record: A11yRecord = {
    name: options.name,
    lane: 'e2e',
    project: testInfo.project.name,
    theme: options.theme,
    locale: options.locale,
    pass: results.violations.length === 0 && contrastIncomplete.length === 0,
    violationCount: results.violations.length,
    incompleteCount: results.incomplete.length,
    contrastIncomplete: contrastIncomplete.length,
    violations: results.violations.map((rule) => ({
      id: rule.id,
      impact: rule.impact ?? null,
      help: rule.help,
      helpUrl: rule.helpUrl,
      nodes: rule.nodes.map((node) => ({
        target: node.target.map(String),
        html: node.html,
        failureSummary: node.failureSummary ?? '',
      })),
    })),
    incomplete: results.incomplete.map((rule) => ({
      id: rule.id,
      impact: rule.impact ?? null,
      nodes: rule.nodes.length,
    })),
    generatedAt: new Date().toISOString(),
  }

  const filename = ['e2e', testInfo.project.name, options.name, options.theme, options.locale]
    .map(slug)
    .join('__')
  const path = join(process.cwd(), 'test-results', 'a11y', `${filename}.json`)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`, 'utf8')

  await testInfo.attach(`a11y-${slug(options.name)}-${options.theme}-${options.locale}`, {
    body: JSON.stringify(results, null, 2),
    contentType: 'application/json',
  })

  const summary = results.violations.map(formatRule).join('\n')
  expect(
    results.violations,
    `Accessibility violations in "${options.name}" (${options.theme}/${options.locale}, ${testInfo.project.name}):\n${summary}`,
  ).toEqual([])

  const incompleteSummary = contrastIncomplete
    .flatMap((rule) => rule.nodes.map((node) => `    - ${node.target.map(String).join(' ')}: ${node.html}`))
    .join('\n')
  expect(
    contrastIncomplete,
    `color-contrast could not be evaluated in "${options.name}" (${options.theme}/${options.locale}, ${testInfo.project.name}); make the foreground/background pair resolvable:\n${incompleteSummary}`,
  ).toEqual([])
}
