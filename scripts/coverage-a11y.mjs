#!/usr/bin/env node
/**
 * Aggregate the per-scan accessibility records from both lanes.
 *
 * `pnpm test:a11y` and `pnpm coverage:unit` / `coverage:e2e` write one JSON file
 * per axe scan under `test-results/a11y/` (unit `unit__*`, browser `e2e__*`).
 * This reporter reads them all, writes `coverage/a11y/index.html` and
 * `coverage/a11y/summary.json`, and gates the run at 100%: a single failing
 * record (violation, or an unresolved browser `color-contrast` sample) exits
 * non-zero and names the rule, screen, project, theme and locale.
 *
 * jsdom has no layout, so the unit lane records `color-contrast` as
 * `incomplete`. Those are documented non-failures and are reported separately;
 * the browser lane gates contrast for real.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const inputDir = join(root, 'test-results', 'a11y')
const outputDir = join(root, 'coverage', 'a11y')
const summaryPath = join(outputDir, 'summary.json')
const reportPath = join(outputDir, 'index.html')

const NOTES = [
  'jsdom records color-contrast as incomplete (no layout); the unit lane never counts that as a pass or a failure.',
  'The browser lane fails when a real-browser contrast sample is still incomplete, so contrast is gated there.',
  'Both lanes write one record per scan; the denominator is every record present when this reporter runs.',
]

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function readRecords() {
  if (!existsSync(inputDir)) return []

  const records = []
  for (const file of readdirSync(inputDir).filter((name) => name.endsWith('.json')).sort()) {
    const path = join(inputDir, file)
    let record
    try {
      record = JSON.parse(readFileSync(path, 'utf8'))
    } catch (error) {
      throw new Error(`cannot parse a11y record ${file}: ${error.message}`, { cause: error })
    }
    if (!record || typeof record !== 'object') {
      throw new Error(`a11y record ${file} is not an object`)
    }
    records.push({
      ...record,
      lane: record.lane ?? (file.startsWith('e2e__') ? 'e2e' : 'unit'),
      project: record.project ?? 'jsdom',
      pass: record.pass === true,
      violations: Array.isArray(record.violations) ? record.violations : [],
      incomplete: Array.isArray(record.incomplete) ? record.incomplete : [],
      contrastIncomplete: Number(record.contrastIncomplete ?? 0),
      file,
    })
  }
  return records
}

function buildSummary(records) {
  const lanes = {}
  const screens = []
  const violationsByRule = new Map()
  const incompleteByLane = { unit: new Map(), e2e: new Map() }

  for (const record of records) {
    const lane = lanes[record.lane] ?? { scans: 0, passed: 0, failed: 0 }
    lane.scans += 1
    if (record.pass) lane.passed += 1
    else lane.failed += 1
    lanes[record.lane] = lane

    screens.push({
      lane: record.lane,
      name: record.name,
      project: record.project,
      theme: record.theme ?? 'unknown',
      locale: record.locale ?? 'unknown',
      pass: record.pass,
      violationCount: Number(record.violationCount ?? record.violations.length),
      incompleteCount: Number(record.incompleteCount ?? record.incomplete.length),
      contrastIncomplete: record.contrastIncomplete,
    })

    for (const rule of record.violations) {
      const entry = violationsByRule.get(rule.id) ?? {
        rule: rule.id,
        impact: rule.impact ?? 'unknown',
        help: rule.help ?? '',
        helpUrl: rule.helpUrl ?? '',
        count: 0,
        scans: [],
      }
      entry.count += 1
      entry.scans.push({
        name: record.name,
        lane: record.lane,
        project: record.project,
        theme: record.theme ?? 'unknown',
        locale: record.locale ?? 'unknown',
        nodes: (rule.nodes ?? []).map((node) => ({
          target: node.target ?? [],
          html: node.html ?? '',
          failureSummary: node.failureSummary ?? '',
        })),
      })
      violationsByRule.set(rule.id, entry)
    }

    // A browser contrast sample axe could not resolve is a gate failure even
    // when there are no "violations".
    if (record.contrastIncomplete > 0) {
      const entry = violationsByRule.get('color-contrast:incomplete') ?? {
        rule: 'color-contrast (incomplete)',
        impact: 'serious',
        help: 'axe could not resolve the foreground/background pair in the browser',
        helpUrl: 'https://dequeuniversity.com/rules/axe/4.11/color-contrast',
        count: 0,
        scans: [],
      }
      entry.count += 1
      entry.scans.push({
        name: record.name,
        lane: record.lane,
        project: record.project,
        theme: record.theme ?? 'unknown',
        locale: record.locale ?? 'unknown',
        nodes: [],
      })
      violationsByRule.set('color-contrast:incomplete', entry)
    }

    const laneIncomplete = incompleteByLane[record.lane] ?? new Map()
    for (const rule of record.incomplete) {
      laneIncomplete.set(rule.id, (laneIncomplete.get(rule.id) ?? 0) + 1)
    }
    incompleteByLane[record.lane] = laneIncomplete
  }

  const scans = records.length
  const passed = records.filter((record) => record.pass).length
  const failed = scans - passed
  const passRate = scans === 0 ? 0 : Math.round((passed / scans) * 10000) / 100

  const incomplete = {}
  for (const [lane, rules] of Object.entries(incompleteByLane)) {
    incomplete[lane] = [...rules.entries()]
      .map(([rule, count]) => ({ rule, scans: count }))
      .sort((a, b) => a.rule.localeCompare(b.rule))
  }

  return {
    generatedAt: new Date().toISOString(),
    pass: scans > 0 && failed === 0,
    passRate,
    totals: { scans, passed, failed },
    lanes,
    screens,
    violations: [...violationsByRule.values()].sort((a, b) => a.rule.localeCompare(b.rule)),
    incomplete,
    notes: NOTES,
  }
}

function failureLines(summary) {
  const lines = []
  for (const violation of summary.violations) {
    for (const scan of violation.scans) {
      lines.push(
        `  [${violation.impact}] ${violation.rule} — screen "${scan.name}", project ${scan.project}, theme ${scan.theme}, locale ${scan.locale}`,
      )
    }
  }
  return lines
}

function renderHtml(summary) {
  const laneRows = Object.entries(summary.lanes)
    .map(
      ([lane, stats]) => `<tr>
        <td>${escapeHtml(lane)}</td>
        <td class="numeric">${stats.scans}</td>
        <td class="numeric">${stats.passed}</td>
        <td class="numeric">${stats.failed}</td>
      </tr>`,
    )
    .join('\n')

  const screenRows = summary.screens
    .map((scan) => {
      const state = scan.pass
        ? '<span class="ok">pass</span>'
        : `<span class="fail">fail</span>${scan.contrastIncomplete > 0 ? ' (contrast incomplete)' : ''}`
      return `<tr>
        <td>${escapeHtml(scan.name)}</td>
        <td>${escapeHtml(scan.lane)}</td>
        <td>${escapeHtml(scan.project)}</td>
        <td>${escapeHtml(scan.theme)}</td>
        <td>${escapeHtml(scan.locale)}</td>
        <td class="numeric">${scan.violationCount}</td>
        <td class="numeric">${scan.incompleteCount}</td>
        <td>${state}</td>
      </tr>`
    })
    .join('\n')

  const violationBlocks = summary.violations.length === 0
    ? '<p class="ok">No violations recorded.</p>'
    : summary.violations
      .map((violation) => {
        const scans = violation.scans
          .map(
            (scan) => `<li>
              <strong>${escapeHtml(scan.name)}</strong> — lane ${escapeHtml(scan.lane)}, project ${escapeHtml(scan.project)}, theme ${escapeHtml(scan.theme)}, locale ${escapeHtml(scan.locale)}
              ${scan.nodes.length > 0 ? `<ul>${scan.nodes.map((node) => `<li><code>${escapeHtml((node.target || []).join(' '))}</code> — ${escapeHtml(node.html)}<br><small>${escapeHtml(node.failureSummary)}</small></li>`).join('')}</ul>` : ''}
            </li>`,
          )
          .join('')
        return `<article class="violation">
          <h3>[${escapeHtml(violation.impact)}] ${escapeHtml(violation.rule)}</h3>
          <p>${escapeHtml(violation.help)} — <a href="${escapeHtml(violation.helpUrl)}">${escapeHtml(violation.helpUrl)}</a></p>
          <ul>${scans}</ul>
        </article>`
      })
      .join('\n')

  const incompleteRows = Object.entries(summary.incomplete)
    .flatMap(([lane, rules]) => rules.map((rule) => ({ lane, ...rule })))
    .map(
      (rule) => `<tr><td>${escapeHtml(rule.lane)}</td><td>${escapeHtml(rule.rule)}</td><td class="numeric">${rule.scans}</td></tr>`,
    )
    .join('\n')

  const state = summary.pass
    ? '<span class="ok">100% passing</span>'
    : '<span class="fail">gate failed</span>'

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Accessibility coverage</title>
<style>
  :root { color-scheme: light dark; --bg:#0b1020; --panel:#141b30; --ink:#e7ecf7; --muted:#9aa6c0; --line:#243050; --ok:#3ddc97; --fail:#ff6b81; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 32px; font: 15px/1.55 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; background: var(--bg); color: var(--ink); }
  h1, h2, h3 { line-height: 1.25; }
  h1 { margin: 0 0 4px; font-size: 26px; }
  h2 { margin: 32px 0 12px; font-size: 19px; border-bottom: 1px solid var(--line); padding-bottom: 8px; }
  p, li { color: var(--muted); }
  a { color: #82b1ff; }
  .cards { display: flex; flex-wrap: wrap; gap: 12px; margin: 20px 0; }
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 14px 18px; min-width: 160px; }
  .card .value { display: block; font-size: 26px; font-weight: 650; color: var(--ink); }
  .card .label { font-size: 12px; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); }
  table { width: 100%; border-collapse: collapse; background: var(--panel); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
  th, td { padding: 8px 10px; text-align: left; border-bottom: 1px solid var(--line); vertical-align: top; }
  th { font-size: 12px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
  tr:last-child td { border-bottom: 0; }
  .numeric { text-align: right; font-variant-numeric: tabular-nums; }
  .ok { color: var(--ok); font-weight: 600; }
  .fail { color: var(--fail); font-weight: 600; }
  .violation { background: var(--panel); border: 1px solid var(--fail); border-radius: 12px; padding: 14px 18px; margin: 12px 0; }
  .violation h3 { margin: 0 0 6px; font-size: 16px; }
  code { background: #0a0e19; border: 1px solid var(--line); border-radius: 6px; padding: 1px 5px; }
  .note { border-left: 3px solid var(--line); padding-left: 14px; }
</style>
</head>
<body>
  <h1>Accessibility coverage</h1>
  <p>Aggregated from <code>test-results/a11y/*.json</code> (unit + browser lanes) at ${escapeHtml(summary.generatedAt)}.</p>
  <p>Gate: ${state} — <strong>${summary.passRate}%</strong> of ${summary.totals.scans} scans pass.</p>

  <div class="cards">
    <div class="card"><span class="value">${summary.totals.scans}</span><span class="label">scans</span></div>
    <div class="card"><span class="value ok">${summary.totals.passed}</span><span class="label">passed</span></div>
    <div class="card"><span class="value ${summary.totals.failed ? 'fail' : ''}">${summary.totals.failed}</span><span class="label">failed</span></div>
    <div class="card"><span class="value">${summary.passRate}%</span><span class="label">pass rate</span></div>
  </div>

  <h2>Lanes</h2>
  <table>
    <thead><tr><th>Lane</th><th class="numeric">Scans</th><th class="numeric">Passed</th><th class="numeric">Failed</th></tr></thead>
    <tbody>${laneRows}</tbody>
  </table>

  <h2>Failures</h2>
  ${violationBlocks}

  <h2>Incomplete (not failures)</h2>
  ${incompleteRows ? `<table><thead><tr><th>Lane</th><th>Rule</th><th class="numeric">Scans</th></tr></thead><tbody>${incompleteRows}</tbody></table>` : '<p class="ok">None recorded.</p>'}
  <div class="note">${summary.notes.map((note) => `<p>${escapeHtml(note)}</p>`).join('')}</div>

  <h2>Scans</h2>
  <table>
    <thead><tr><th>Screen</th><th>Lane</th><th>Project</th><th>Theme</th><th>Locale</th><th class="numeric">Violations</th><th class="numeric">Incomplete</th><th>Result</th></tr></thead>
    <tbody>${screenRows}</tbody>
  </table>
</body>
</html>
`
}

function main() {
  const records = readRecords()
  const summary = buildSummary(records)

  mkdirSync(outputDir, { recursive: true })
  writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
  writeFileSync(reportPath, renderHtml(summary), 'utf8')

  if (records.length === 0) {
    console.error(`[a11y] no records found under ${inputDir}`)
    console.error('[a11y] run `pnpm test:a11y` or `pnpm coverage` first')
    process.exitCode = 1
    return
  }

  if (!summary.pass) {
    console.error(`[a11y] ${summary.passRate}% of ${summary.totals.scans} scans pass; 100% required`)
    for (const line of failureLines(summary)) console.error(line)
    console.error(`[a11y] report: ${reportPath}`)
    process.exitCode = 1
    return
  }

  console.log(`[a11y] ${summary.totals.passed}/${summary.totals.scans} scans pass (100%)`)
  console.log(`[a11y] report: ${reportPath}`)
}

main()
