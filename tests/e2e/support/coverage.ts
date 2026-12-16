/**
 * V8 coverage for the Playwright lane.
 *
 * Playwright has no native coverage, so each page records native V8 coverage
 * through the Chrome DevTools Protocol while the test runs. `stopPageCoverage`
 * keeps only the bundle scripts served by `vite preview`, persists one raw
 * entry file per page under `coverage/.raw/`, and the report itself is built in
 * `globalTeardown` (a different process from the workers) by
 * `monocart-coverage-reports`.
 *
 * The bundle is built with source maps (`vite.config.ts` → `build.sourcemap`),
 * so the report is expressed in original `src/**` paths. Unvisited source files
 * are added at 0% through monocart's `all` option, transformed with esbuild so
 * TypeScript/TSX can be parsed. `src/lambda/**` is excluded because the browser
 * never loads that runtime; it is covered by the unit lane instead.
 *
 * Normal runs are untouched: collection only starts when `COVERAGE=1`, which
 * only `pnpm coverage:e2e` sets.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { CDPSession, Page } from '@playwright/test'
import { transform } from 'esbuild'
import { CoverageReport } from 'monocart-coverage-reports'

const root = process.cwd()
const coverageDir = join(root, 'coverage')
const rawDir = join(coverageDir, '.raw')
const distDir = join(root, 'dist')

/** Source files the E2E report must never claim: other runtimes and helpers. */
const EXCLUDED_SOURCES = [
  'src/lambda/',
  'tests/unit/',
  'src/main.tsx',
]

const EXCLUDED_FILE = /\.test\.(ts|tsx)$/

interface ScriptCoverage {
  scriptId: string
  url: string
  functions: unknown[]
}

interface RawEntry {
  url: string
  scriptId: string
  functions: unknown[]
  /** Bundle source, so the teardown process can resolve its source map. */
  source: string
}

/** Whether the current run asked for coverage (`pnpm coverage:e2e`). */
export function coverageEnabled(): boolean {
  return process.env.COVERAGE === '1'
}

const sessions = new WeakMap<Page, CDPSession>()

/** Start precise V8 coverage for one page. Safe to call when disabled. */
export async function startPageCoverage(page: Page): Promise<void> {
  if (!coverageEnabled()) return
  const session = await page.context().newCDPSession(page)
  await session.send('Profiler.enable')
  await session.send('Profiler.startPreciseCoverage', { callCount: true, detailed: true })
  sessions.set(page, session)
}

/** Bundle scripts only: `/assets/*.js` from the preview server can be read from `dist/`. */
function toRawEntry(script: ScriptCoverage): RawEntry | undefined {
  if (!script.url) return undefined
  let url: URL
  try {
    url = new URL(script.url)
  } catch {
    return undefined
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
  if (!url.pathname.startsWith('/assets/') || !url.pathname.endsWith('.js')) return undefined

  const distFile = join(distDir, decodeURIComponent(url.pathname))
  if (!existsSync(distFile)) return undefined

  return {
    url: pathToFileURL(distFile).href,
    scriptId: script.scriptId,
    functions: script.functions,
    source: readFileSync(distFile, 'utf8'),
  }
}

/** Take the page's coverage, persist it as raw JSON and stop collecting. */
export async function stopPageCoverage(page: Page): Promise<void> {
  const session = sessions.get(page)
  if (!session) return
  sessions.delete(page)

  try {
    const { result } = (await session.send('Profiler.takePreciseCoverage')) as {
      result: ScriptCoverage[]
    }
    const entries = result
      .map(toRawEntry)
      .filter((entry): entry is RawEntry => entry !== undefined)

    if (entries.length > 0) {
      mkdirSync(rawDir, { recursive: true })
      const filename = `raw-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.json`
      writeFileSync(join(rawDir, filename), `${JSON.stringify(entries)}\n`, 'utf8')
    }
  } finally {
    await session.send('Profiler.stopPreciseCoverage').catch(() => undefined)
    await session.detach().catch(() => undefined)
  }
}

/** Normalize a coverage source path to a repo-relative POSIX path. */
function relativeSource(sourcePath: string): string {
  const normalized = sourcePath.replaceAll('\\', '/')
  const absolute = normalized.startsWith('/') ? normalized : join(root, normalized)
  return relative(root, absolute).replaceAll('\\', '/')
}

/** Files the E2E report keeps: original `src/**`, excluding helpers and tests. */
function isReportableSource(sourcePath: string): boolean {
  const file = relativeSource(sourcePath)
  if (!file.startsWith('src/')) return false
  if (EXCLUDED_SOURCES.some((prefix) => file.startsWith(prefix))) return false
  return !EXCLUDED_FILE.test(file)
}

/**
 * Build `coverage/e2e/` from the raw entries of every page. Called from the
 * Playwright `globalTeardown`, so it runs once, after all workers finished.
 */
export async function generateE2eCoverage(): Promise<void> {
  if (!coverageEnabled()) return
  if (!existsSync(rawDir)) {
    console.warn('[coverage] no raw E2E coverage under coverage/.raw; skipping the E2E report')
    return
  }

  const report = new CoverageReport({
    name: 'E2E coverage',
    outputDir: join(coverageDir, 'e2e'),
    reports: ['v8', ['json-summary', { file: 'coverage-summary.json' }], 'console-summary'],
    all: {
      dir: ['src'],
      filter: (filePath: string) => {
        const file = relativeSource(filePath)
        if (!/\.(ts|tsx)$/.test(file)) return false
        if (EXCLUDED_SOURCES.some((prefix) => file.startsWith(prefix))) return false
        if (EXCLUDED_FILE.test(file)) return false
        return true
      },
      transformer: async (entry: { url: string; source: string; [key: string]: unknown }) => {
        const file = new URL(entry.url).pathname
        const loader = file.endsWith('.tsx') ? 'tsx' : file.endsWith('.ts') ? 'ts' : 'jsx'
        const result = await transform(entry.source, {
          loader,
          format: 'esm',
          target: 'es2022',
          sourcefile: file,
          sourcemap: true,
        })
        entry.source = result.code
        entry.sourceMap = result.map ? JSON.parse(result.map) : undefined
      },
    },
    outputFilter: (entry: { sourcePath: string }) => isReportableSource(entry.sourcePath),
  })

  const files = readdirSync(rawDir).filter((file) => file.endsWith('.json'))
  let added = 0
  for (const file of files) {
    const entries = JSON.parse(readFileSync(join(rawDir, file), 'utf8')) as RawEntry[]
    if (entries.length === 0) continue
    await report.add(entries)
    added += entries.length
  }

  if (added === 0) {
    console.warn('[coverage] raw E2E coverage is empty; skipping the E2E report')
    return
  }

  const results = await report.generate()
  if (!results) {
    throw new Error('E2E coverage report was not generated')
  }
}

export default generateE2eCoverage
