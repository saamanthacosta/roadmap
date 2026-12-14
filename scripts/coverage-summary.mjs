#!/usr/bin/env node
/**
 * Combined coverage summary.
 *
 * Unit (Vitest) and E2E (Playwright) coverage instrument different runtimes
 * and measure different things, so this report keeps them side by side. It
 * never prints a merged percentage.
 *
 * Inputs:
 *   coverage/unit/coverage-summary.json  (Vitest v8 + json-summary)
 *   coverage/e2e/coverage-summary.json   (monocart json-summary)
 *   coverage/a11y/summary.json           (scripts/coverage-a11y.mjs)
 *
 * Outputs:
 *   coverage/summary.md
 *   coverage/index.html
 *
 * `--open` regenerates both and opens `coverage/index.html` (pnpm coverage:open).
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.cwd()
const coverageDir = join(root, 'coverage')
const unitSummaryPath = join(coverageDir, 'unit', 'coverage-summary.json')
const e2eSummaryPath = join(coverageDir, 'e2e', 'coverage-summary.json')
const a11ySummaryPath = join(coverageDir, 'a11y', 'summary.json')
const markdownPath = join(coverageDir, 'summary.md')
const htmlPath = join(coverageDir, 'index.html')

const METRICS = ['statements', 'branches', 'functions', 'lines']

function readJson(path) {
  if (!existsSync(path)) return null
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    throw new Error(`cannot parse ${relative(root, path)}: ${error.message}`)
  }
}

/** Read the configured unit thresholds from `vitest.config.ts` (single source). */
async function readUnitThresholds() {
  try {
    const module = await import(pathToFileURL(join(root, 'vitest.config.ts')).href)
    const thresholds = module.default?.test?.coverage?.thresholds
    return thresholds && typeof thresholds === 'object' ? thresholds : null
  } catch (error) {
    console.warn(`[coverage] could not read unit thresholds: ${error.message}`)
    return null
  }
}

function number(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function percent(value) {
  const numeric = number(value)
  return Math.round(numeric * 100) / 100
}

function formatPercent(value) {
  return `${percent(value).toFixed(2)}%`
}

function isUnvisited(entry) {
  const statements = entry?.statements ?? {}
  const lines = entry?.lines ?? {}
  return number(statements.total) > 0 && number(statements.covered) === 0
    || number(lines.total) > 0 && number(lines.covered) === 0
}

/** Flatten an istanbul json-summary into per-file rows (excluding `total`). */
function fileRows(summary) {
  if (!summary) return []
  return Object.entries(summary)
    .filter(([key, value]) => key !== 'total' && value && typeof value === 'object')
    .map(([path, value]) => ({
      path: path.startsWith(root) ? relative(root, path).replaceAll('\\', '/') : path,
      statements: value.statements ?? {},
      branches: value.branches ?? {},
      functions: value.functions ?? {},
      lines: value.lines ?? {},
    }))
    .sort((a, b) => a.path.localeCompare(b.path))
}

function unitGate(summary, thresholds) {
  if (!summary) return null
  const total = summary.total ?? {}
  return METRICS.filter((metric) => thresholds && typeof thresholds[metric] === 'number').map((metric) => {
    const actual = percent(total[metric]?.pct)
    const threshold = thresholds[metric]
    return {
      metric,
      actual,
      threshold,
      pass: actual >= threshold,
    }
  })
}

function buildData() {
  const unit = readJson(unitSummaryPath)
  const e2e = readJson(e2eSummaryPath)
  const a11y = readJson(a11ySummaryPath)
  return { unit, e2e, a11y }
}

function laneMetrics(summary) {
  const total = summary?.total
  if (!total) return null
  return METRICS.map((metric) => ({
    metric,
    covered: number(total[metric]?.covered),
    total: number(total[metric]?.total),
    pct: percent(total[metric]?.pct),
  }))
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function metricTableRows(metrics) {
  if (!metrics) return '<tr><td colspan="3">report not available — run <code>pnpm coverage</code></td></tr>'
  return metrics
    .map(
      (metric) => `<tr>
        <td>${escapeHtml(metric.metric)}</td>
        <td class="numeric">${metric.covered}/${metric.total}</td>
        <td class="numeric">${metric.pct.toFixed(2)}%</td>
      </tr>`,
    )
    .join('\n')
}

function markdown({ unit, e2e, a11y, gate, unvisited, generatedAt }) {
  const unitMetrics = laneMetrics(unit)
  const e2eMetrics = laneMetrics(e2e)
  const unitLine = unitMetrics
    ? unitMetrics.map((metric) => `| ${metric.metric} | ${metric.covered}/${metric.total} | ${metric.pct.toFixed(2)}% |`).join('\n')
    : '| — | not available | — |'
  const e2eLine = e2eMetrics
    ? e2eMetrics.map((metric) => `| ${metric.metric} | ${metric.covered}/${metric.total} | ${metric.pct.toFixed(2)}% |`).join('\n')
    : '| — | not available | — |'
  const gateLine = gate && gate.length > 0
    ? gate
      .map(
        (item) =>
          `| ${item.metric} | ${item.actual.toFixed(2)}% | ${item.threshold}% | ${item.pass ? 'pass' : '**fail**'} |`,
      )
      .join('\n')
    : '| — | — | — | no thresholds configured |'
  const unvisitedList = unvisited.length === 0
    ? '_Every `src/**` file was visited by the browser suite._'
    : unvisited.map((row) => `- \`${row.path}\` — 0%`).join('\n')
  const a11yLine = a11y
    ? `${a11y.totals?.passed ?? 0}/${a11y.totals?.scans ?? 0} scans pass — **${a11y.passRate ?? 0}%** (gate: ${a11y.pass ? 'pass' : 'fail'})`
    : 'not available'

  return `# Coverage summary

Generated ${generatedAt}. Unit and E2E coverage are reported side by side: they
instrument different runtimes, so there is **no merged percentage**.

Reports: [unit](unit/index.html) · [E2E](e2e/index.html) · [accessibility](a11y/index.html)

## Unit (Vitest — \`src/**\`, includes \`src/lambda/**\`)

| Metric | Covered | % |
|---|---|---|
${unitLine}

### Unit thresholds

| Metric | Actual | Threshold | Gate |
|---|---|---|---|
${gateLine}

## E2E (Playwright — original \`src/**\`, \`src/lambda/**\` excluded)

| Metric | Covered | % |
|---|---|---|
${e2eLine}

### E2E unvisited files (0%)

${unvisitedList}

## Accessibility (unit + browser)

${a11yLine}

jsdom \`color-contrast\` \`incomplete\` records are documented non-failures; the
browser lane gates contrast for real.
`
}

function html({ unit, e2e, a11y, gate, unvisited, generatedAt }) {
  const unitMetrics = laneMetrics(unit)
  const e2eMetrics = laneMetrics(e2e)
  const gateRows = gate && gate.length > 0
    ? gate
      .map(
        (item) => `<tr><td>${escapeHtml(item.metric)}</td><td class="numeric">${item.actual.toFixed(2)}%</td><td class="numeric">${item.threshold}%</td><td>${item.pass ? '<span class="ok">pass</span>' : '<span class="fail">fail</span>'}</td></tr>`,
      )
      .join('\n')
    : '<tr><td colspan="4">No thresholds configured.</td></tr>'
  const unvisitedRows = unvisited.length === 0
    ? '<p class="ok">Every <code>src/**</code> file was visited by the browser suite.</p>'
    : `<ul>${unvisited.map((row) => `<li><code>${escapeHtml(row.path)}</code> — 0%</li>`).join('')}</ul>`
  const a11yState = a11y
    ? `<p>${escapeHtml(`${a11y.totals?.passed ?? 0}/${a11y.totals?.scans ?? 0}`)} scans pass — <strong>${a11y.passRate ?? 0}%</strong> (gate: ${a11y.pass ? '<span class="ok">pass</span>' : '<span class="fail">fail</span>'}).</p>`
    : '<p>Not available — run <code>pnpm coverage</code>.</p>'

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Coverage summary</title>
<style>
  :root { color-scheme: light dark; --bg:#0b1020; --panel:#141b30; --ink:#e7ecf7; --muted:#9aa6c0; --line:#243050; --ok:#3ddc97; --fail:#ff6b81; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 32px; font: 15px/1.55 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; background: var(--bg); color: var(--ink); }
  h1, h2, h3 { line-height: 1.25; }
  h1 { margin: 0 0 4px; font-size: 26px; }
  h2 { margin: 32px 0 12px; font-size: 19px; border-bottom: 1px solid var(--line); padding-bottom: 8px; }
  p, li { color: var(--muted); }
  a { color: #82b1ff; }
  .lanes { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 18px; }
  .lane { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 16px 18px; }
  .lane h2 { margin-top: 0; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 7px 9px; text-align: left; border-bottom: 1px solid var(--line); }
  th { font-size: 12px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
  tr:last-child td { border-bottom: 0; }
  .numeric { text-align: right; font-variant-numeric: tabular-nums; }
  .ok { color: var(--ok); font-weight: 600; }
  .fail { color: var(--fail); font-weight: 600; }
  code { background: #0a0e19; border: 1px solid var(--line); border-radius: 6px; padding: 1px 5px; }
  .note { border-left: 3px solid var(--line); padding-left: 14px; }
</style>
</head>
<body>
  <h1>Coverage summary</h1>
  <p>Generated ${escapeHtml(generatedAt)}. Unit and E2E coverage stay side by side — they instrument different runtimes, so there is <strong>no merged percentage</strong>.</p>
  <p>Reports: <a href="unit/index.html">unit</a> · <a href="e2e/index.html">E2E</a> · <a href="a11y/index.html">accessibility</a></p>

  <div class="lanes">
    <section class="lane">
      <h2>Unit — Vitest</h2>
      <p>Instrumented <code>src/**</code>, including <code>src/lambda/**</code> (Node project).</p>
      <table>
        <thead><tr><th>Metric</th><th class="numeric">Covered</th><th class="numeric">%</th></tr></thead>
        <tbody>${metricTableRows(unitMetrics)}</tbody>
      </table>
      <h3>Thresholds</h3>
      <table>
        <thead><tr><th>Metric</th><th class="numeric">Actual</th><th class="numeric">Threshold</th><th>Gate</th></tr></thead>
        <tbody>${gateRows}</tbody>
      </table>
    </section>

    <section class="lane">
      <h2>E2E — Playwright</h2>
      <p>Mapped through production source maps to original <code>src/**</code> paths; <code>src/lambda/**</code> is unit-only.</p>
      <table>
        <thead><tr><th>Metric</th><th class="numeric">Covered</th><th class="numeric">%</th></tr></thead>
        <tbody>${metricTableRows(e2eMetrics)}</tbody>
      </table>
      <h3>Unvisited files (0%)</h3>
      ${unvisitedRows}
    </section>
  </div>

  <h2>Accessibility (unit + browser)</h2>
  ${a11yState}
  <div class="note">
    <p>jsdom records <code>color-contrast</code> as <code>incomplete</code> (no layout) and never counts it as a pass or a failure; the browser lane fails when a real-browser contrast sample is still incomplete.</p>
  </div>
</body>
</html>
`
}

function openReport() {
  const command = process.platform === 'darwin'
    ? ['open', [htmlPath]]
    : process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '', htmlPath]]
      : ['xdg-open', [htmlPath]]
  const child = spawn(command[0], command[1], { detached: true, stdio: 'ignore' })
  child.unref()
}

async function main() {
  const { unit, e2e, a11y } = buildData()
  const thresholds = await readUnitThresholds()
  const gate = unitGate(unit, thresholds)
  const unvisited = fileRows(e2e).filter(isUnvisited)
  const generatedAt = new Date().toISOString()

  const context = { unit, e2e, a11y, gate, unvisited, generatedAt }

  mkdirSync(coverageDir, { recursive: true })
  writeFileSync(markdownPath, markdown(context), 'utf8')
  writeFileSync(htmlPath, html(context), 'utf8')

  console.log(`[coverage] summary: ${relative(root, markdownPath)}`)
  console.log(`[coverage] combined report: ${relative(root, htmlPath)}`)
  for (const item of gate ?? []) {
    console.log(
      `[coverage] unit ${item.metric}: ${item.actual.toFixed(2)}% (threshold ${item.threshold}%) ${item.pass ? 'pass' : 'FAIL'}`,
    )
  }
  if (a11y) {
    console.log(`[coverage] a11y: ${a11y.totals?.passed ?? 0}/${a11y.totals?.scans ?? 0} scans pass (${a11y.passRate ?? 0}%)`)
  }

  if (process.argv.includes('--open')) openReport()
}

main()
