/**
 * axe-core accessibility gate for the jsdom (component) lane.
 *
 * `expectNoA11yViolations()` runs every WCAG 2.0 / 2.1 / 2.2 A + AA rule that
 * axe-core implements, fails on any violation with the rule id, impact,
 * affected nodes and help URL, and records the scan as JSON under
 * `test-results/a11y/` so ROADMAP-43 can aggregate it.
 *
 * jsdom has no layout, so `color-contrast` (and a few other layout-dependent
 * rules) come back as `incomplete` rather than `violations`. Those are recorded
 * but never treated as passes: contrast is asserted in the browser lane, where
 * `e2e/support/a11y.ts` runs the same tags against the real layout.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import axe, { type AxeResults, type Result, type RunOptions } from 'axe-core'

/** WCAG 2.0/2.1/2.2 A + AA rule tags. `wcag22a` has no rules of its own. */
export const A11Y_TAGS = [
  'wcag2a',
  'wcag2aa',
  'wcag21a',
  'wcag21aa',
  'wcag22aa',
] as const

export type A11yLane = 'unit' | 'e2e'
export type A11yTheme = 'light' | 'dark'

export interface A11yScanOptions {
  /** Matrix row this scan proves, e.g. `app/empty` or `settings/masked-key`. */
  name: string
  /** Lane that produced the result. Defaults to `unit`. */
  lane?: A11yLane
  /** Theme rendered for the scan. */
  theme?: A11yTheme
  /** Locale rendered for the scan. */
  locale?: string
  /** Playwright project name for the browser lane. */
  project?: string
  /** Extra axe options. Rule exclusions must be documented in docs/a11y.md. */
  runOptions?: RunOptions
}

export interface A11yScanRecord {
  name: string
  lane: A11yLane
  theme: A11yTheme
  locale: string
  project?: string
  pass: boolean
  violationCount: number
  incompleteCount: number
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

function toRecord(results: AxeResults, options: A11yScanOptions): A11yScanRecord {
  return {
    name: options.name,
    lane: options.lane ?? 'unit',
    theme: options.theme ?? 'light',
    locale: options.locale ?? 'en-US',
    project: options.project,
    pass: results.violations.length === 0,
    violationCount: results.violations.length,
    incompleteCount: results.incomplete.length,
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

/** Where per-scan JSON is written; ROADMAP-43 and ROADMAP-44 consume it. */
export function a11yReportPath(record: Pick<A11yScanRecord, 'name' | 'lane' | 'theme' | 'locale' | 'project'>): string {
  const parts = [record.lane, record.project ?? 'jsdom', record.name, record.theme, record.locale]
  return join(process.cwd(), 'test-results', 'a11y', `${parts.map(slug).join('__')}.json`)
}

/** Persist one scan even when it fails, so the report can name rule + screen. */
export function writeA11yRecord(record: A11yScanRecord): void {
  const path = a11yReportPath(record)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`, 'utf8')
}

/** Run the WCAG gate against `container` and return the raw axe results. */
export async function runA11yScan(
  container: Element,
  options: A11yScanOptions,
): Promise<AxeResults> {
  const results = await axe.run(container, {
    runOnly: { type: 'tag', values: [...A11Y_TAGS] },
    ...options.runOptions,
  })
  writeA11yRecord(toRecord(results, options))
  return results
}

/**
 * Assert that `container` has zero WCAG A/AA violations.
 *
 * Throws a readable error listing every violating rule and node. Incomplete
 * results (jsdom contrast) are written to the report but do not fail the scan.
 */
export async function expectNoA11yViolations(
  container: Element,
  options: A11yScanOptions,
): Promise<AxeResults> {
  const results = await runA11yScan(container, options)
  if (results.violations.length > 0) {
    const summary = results.violations.map(formatRule).join('\n')
    throw new Error(
      `Accessibility violations in "${options.name}" (${results.violations.length} rule(s)):\n${summary}`,
    )
  }
  return results
}

declare module 'vitest' {
  interface Assertion<R extends void | Promise<void> = void, T = unknown> {
    toHaveNoA11yViolations(options: A11yScanOptions): R
  }
  interface AsymmetricMatchersContaining {
    toHaveNoA11yViolations(options: A11yScanOptions): Promise<void>
  }
}

/** Vitest matcher wrapper registered in `setup.ts`. */
export const toHaveNoA11yViolations = async (
  received: Element,
  options: A11yScanOptions,
): Promise<{ pass: boolean; message: () => string }> => {
  const results = await runA11yScan(received, options)
  const pass = results.violations.length === 0
  return {
    pass,
    message: () =>
      pass
        ? `Expected "${options.name}" to have accessibility violations, but none were found`
        : `Accessibility violations in "${options.name}":\n${results.violations
            .map(formatRule)
            .join('\n')}`,
  }
}
