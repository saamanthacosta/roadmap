/**
 * Playwright fixtures and the app driver used by every spec.
 *
 * `mock` owns the hermetic SSE server for one test and fails the test if the
 * browser tried to reach any non-local URL. `app` wraps the handful of
 * interactions every spec needs (start, send, sessions, dialogs, downloads) so
 * specs describe behaviour instead of DOM plumbing.
 *
 * Layout-aware helpers hide the desktop/mobile split: at >= 768px the sidebar
 * is a fixed column and at >= 1024px the study tools are a fixed rail; below
 * those widths the same bodies live in native `<dialog>` drawers opened from
 * the header. Queries are scoped to the visible container because the hidden
 * desktop rail stays in the DOM next to the drawer on phones.
 */
import { expect, test as base, type Download, type Locator, type Page } from '@playwright/test'
import type { ChatSession } from '../../src/lib/chat/sessions'
import { createSession } from '../../src/lib/chat/sessions'
import type { RoadmapStepSize } from '../../src/lib/roadmap/prompt'
import type { Roadmap } from '../../src/lib/roadmap/types'
import type { LlmSettings } from '../../src/lib/settings/llm-settings'
import { defaultSettingsFor, resolveProvider } from '../../src/lib/settings/llm-settings'
import type { StreamPhase } from '../../src/lib/streaming/stream-phase'
import type { RoadmapChatMessage } from '../../src/lib/streaming/use-chat-stream'
import type { StudyKit } from '../../src/lib/study/types'
import type { ThemeMode } from '../../src/lib/theme/theme'
import type { Locale } from '../../src/lib/i18n/locale'
import { sampleRoadmap } from '../../src/test/fixtures'
import { coverageEnabled, startPageCoverage, stopPageCoverage } from './coverage'
import { createMock, type MockServer } from './llm'
import { seedStorage, type SeedOptions } from './seed'

/** Provider presets the driver can point at its own mock server. */
export type MockProvider = 'openai' | 'anthropic' | 'openai-compatible'

export interface StartOptions extends Omit<SeedOptions, 'settings'> {
  /** Provider preset for the default mock-backed settings (default `openai`). */
  provider?: MockProvider
  /**
   * Settings overrides applied over registry defaults. `null` seeds no settings
   * key at all (first run); omitted settings are configured against the mock.
   */
  settings?: Partial<LlmSettings> | null
  /** Skip waiting for the app shell; used only by navigation tests. */
  waitForApp?: boolean
}

export interface RoadmapSessionOptions {
  id?: string
  title?: string
  prompt?: string
  roadmap?: Roadmap
  studyKit?: StudyKit
  stepSize?: RoadmapStepSize
  createdAt?: number
  updatedAt?: number
  extraMessages?: RoadmapChatMessage[]
}

/** A listed session with one settled roadmap turn, the shape most specs want. */
export function roadmapSession(options: RoadmapSessionOptions = {}): ChatSession {
  const prompt = options.prompt ?? 'Learn Rust'
  const roadmap = options.roadmap ?? sampleRoadmap
  return createSession({
    id: options.id ?? 'session-rust',
    title: options.title ?? 'Learn Rust',
    createdAt: options.createdAt ?? 1_700_000_000_000,
    updatedAt: options.updatedAt ?? 1_700_000_100_000,
    stepSize: options.stepSize,
    messages: [
      { role: 'user', content: prompt },
      {
        role: 'assistant',
        content: JSON.stringify(roadmap),
        streamStatus: 'done',
        roadmap,
      },
      ...(options.extraMessages ?? []),
    ],
    studyKit: options.studyKit,
  })
}

/** Thin driver over one page + its mock server. */
export class AppDriver {
  constructor(
    readonly page: Page,
    readonly mock: MockServer,
  ) {}

  /* ---------------------------------------------------------------------- */
  /* Navigation                                                              */
  /* ---------------------------------------------------------------------- */

  /** Seed storage, open the app and wait for its shell. */
  async start(options: StartOptions = {}): Promise<void> {
    let settings: LlmSettings | null
    if (options.settings === null) {
      settings = null
    } else {
      const providerId = options.settings?.providerId ?? options.provider ?? 'openai'
      const defaults = defaultSettingsFor(providerId)
      const requiresKey = resolveProvider(providerId).requiresApiKey
      settings = {
        ...defaults,
        baseUrl: this.baseUrlFor(providerId),
        apiKey: requiresKey ? 'sk-e2e' : '',
        ...options.settings,
      }
    }

    await seedStorage(this.page, {
      settings,
      sessions: options.sessions,
      activeId: options.activeId,
      rawSessionsV2: options.rawSessionsV2,
      rawSessionsV1: options.rawSessionsV1,
      theme: options.theme,
      locale: options.locale,
      browserLanguages: options.browserLanguages,
      blockWrites: options.blockWrites,
    })

    await this.page.goto('/')
    if (options.waitForApp !== false) {
      await expect(this.page.getByTestId('header-app-title')).toBeVisible()
    }
  }

  /** Reload and wait for the app shell again. */
  async reload(): Promise<void> {
    await this.page.reload()
    await expect(this.page.getByTestId('header-app-title')).toBeVisible()
  }

  /** Mock base URL for a registry provider id. */
  baseUrlFor(providerId: string): string {
    switch (providerId) {
      case 'anthropic':
        return this.mock.baseUrls.anthropic
      case 'openai-compatible':
        return this.mock.baseUrls.compat
      case 'openai':
      default:
        return this.mock.baseUrls.openai
    }
  }

  viewport(): { width: number; height: number } {
    return this.page.viewportSize() ?? { width: 1280, height: 800 }
  }

  isNarrowSidebar(): boolean {
    return this.viewport().width < 768
  }

  isNarrowStudyTools(): boolean {
    return this.viewport().width < 1024
  }

  /* ---------------------------------------------------------------------- */
  /* Chat composer and transcript                                            */
  /* ---------------------------------------------------------------------- */

  composer() {
    return this.page.getByTestId('composer-input')
  }

  sendButton() {
    return this.page.getByTestId('composer-send-button')
  }

  stopButton() {
    return this.page.getByTestId('composer-stop-button')
  }

  /** Fill the composer and click Send, waiting for the button to be enabled. */
  async send(text: string): Promise<void> {
    await this.composer().fill(text)
    await expect(this.sendButton()).toBeEnabled()
    await this.sendButton().click()
  }

  /** Fill the composer without sending (Enter/Shift+Enter tests). */
  async type(text: string): Promise<void> {
    await this.composer().fill(text)
  }

  assistantTurns(): Locator {
    return this.page.locator(
      '[data-testid="chat-message"][data-role="assistant"]',
    )
  }

  lastAssistant(): Locator {
    return this.assistantTurns().last()
  }

  userTurns(): Locator {
    return this.page.locator('[data-testid="chat-message"][data-role="user"]')
  }

  /** Wait until no stream is in flight (the Stop button becomes Send again). */
  async expectIdle(): Promise<void> {
    await expect(this.sendButton()).toBeVisible()
  }

  /** Assert the last assistant turn renders the given derived phase. */
  async expectPhase(phase: StreamPhase): Promise<void> {
    const turn = this.lastAssistant()
    switch (phase) {
      case 'thinking':
      case 'drafting':
      case 'refining':
      case 'stopped':
        await expect(turn.getByTestId('stream-status')).toHaveAttribute(
          'data-phase',
          phase,
        )
        break
      case 'ready':
        await expect(turn.getByTestId('roadmap-graph')).toBeVisible()
        break
      case 'invalid':
        await expect(turn.getByTestId('turn-warning')).toBeVisible()
        break
      case 'off-topic':
        await expect(turn.getByTestId('turn-off-topic')).toBeVisible()
        break
      case 'error':
        await expect(turn.getByTestId('turn-error')).toBeVisible()
        break
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Sessions sidebar                                                        */
  /* ---------------------------------------------------------------------- */

  /** Visible sidebar container: fixed column on desktop, drawer on phones. */
  sidebar(): Locator {
    return this.isNarrowSidebar()
      ? this.page.getByTestId('sidebar-drawer')
      : this.page.getByTestId('sidebar')
  }

  async openSidebar(): Promise<void> {
    if (!this.isNarrowSidebar()) return
    const drawer = this.page.getByTestId('sidebar-drawer')
    if (await drawer.isVisible()) return
    await this.page.getByTestId('header-sidebar-toggle-button').click()
    await expect(drawer).toBeVisible()
  }

  async closeSidebar(): Promise<void> {
    if (!this.isNarrowSidebar()) return
    const drawer = this.page.getByTestId('sidebar-drawer')
    if (!(await drawer.isVisible())) return
    await this.page.keyboard.press('Escape')
    await expect(drawer).toBeHidden()
  }

  sessionItem(id: string): Locator {
    return this.sidebar().locator(
      `[data-testid="sidebar-session-item"][data-session-id="${id}"]`,
    )
  }

  sessionSelect(id: string): Locator {
    return this.sessionItem(id).getByTestId('sidebar-session-select-button')
  }

  async selectSession(id: string): Promise<void> {
    await this.openSidebar()
    await this.sessionSelect(id).click()
  }

  async newSession(): Promise<void> {
    await this.openSidebar()
    await this.sidebar().getByTestId('sidebar-new-session-button').click()
  }

  async renameSession(id: string, title: string): Promise<void> {
    await this.openSidebar()
    const item = this.sessionItem(id)
    await item.getByTestId('sidebar-session-menu-trigger').click()
    await item.getByTestId('sidebar-session-rename-button').click()
    const input = this.sidebar().getByTestId('sidebar-rename-input')
    await input.fill(title)
    await input.press('Enter')
  }

  /** Open the delete confirmation without confirming it. */
  async askDeleteSession(id: string): Promise<void> {
    await this.openSidebar()
    const item = this.sessionItem(id)
    await item.getByTestId('sidebar-session-menu-trigger').click()
    await item.getByTestId('sidebar-session-delete-button').click()
    await expect(item.getByTestId('sidebar-delete-confirm')).toBeVisible()
  }

  async deleteSession(id: string): Promise<void> {
    await this.askDeleteSession(id)
    await this.sessionItem(id).getByTestId('sidebar-delete-confirm-button').click()
  }

  /* ---------------------------------------------------------------------- */
  /* Settings                                                                */
  /* ---------------------------------------------------------------------- */

  settingsDialog(): Locator {
    return this.page.getByTestId('settings-dialog')
  }

  async openSettings(): Promise<void> {
    await this.page.getByTestId('header-settings-button').click()
    await expect(this.settingsDialog()).toBeVisible()
  }

  async closeSettings(): Promise<void> {
    await this.page.getByTestId('settings-close-button').click()
    await expect(this.settingsDialog()).toBeHidden()
  }

  /* ---------------------------------------------------------------------- */
  /* Study tools                                                             */
  /* ---------------------------------------------------------------------- */

  /** Visible study-tools container: rail on wide screens, drawer below `lg`. */
  studyTools(): Locator {
    return this.isNarrowStudyTools()
      ? this.page.getByTestId('study-drawer')
      : this.page.getByTestId('study-rail')
  }

  async openStudyTools(): Promise<void> {
    if (!this.isNarrowStudyTools()) return
    const drawer = this.page.getByTestId('study-drawer')
    if (await drawer.isVisible()) return
    await this.page.getByTestId('header-study-tools-toggle-button').click()
    await expect(drawer).toBeVisible()
  }

  async closeStudyTools(): Promise<void> {
    if (!this.isNarrowStudyTools()) return
    const drawer = this.page.getByTestId('study-drawer')
    if (!(await drawer.isVisible())) return
    await this.studyTools().getByTestId('study-close-button').click()
    await expect(drawer).toBeHidden()
  }

  studyTool(tool: string): Locator {
    return this.studyTools().locator(
      `[data-testid="study-tool-button"][data-tool="${tool}"]`,
    )
  }

  artifactPanel(tool: string): Locator {
    return this.studyTools().locator(
      `[data-testid="study-artifact-panel"][data-tool="${tool}"]`,
    )
  }

  async generateArtifact(tool: string): Promise<void> {
    await this.openStudyTools()
    await this.studyTool(tool).click()
    await expect(this.artifactPanel(tool)).toBeVisible()
  }

  /* ---------------------------------------------------------------------- */
  /* Roadmap graph and node dialog                                           */
  /* ---------------------------------------------------------------------- */

  graph(): Locator {
    return this.lastAssistant().getByTestId('roadmap-graph')
  }

  node(id: string): Locator {
    return this.graph().locator(
      `[data-testid="roadmap-node"][data-node-id="${id}"]`,
    )
  }

  nodeDialog(): Locator {
    return this.page.getByTestId('node-dialog')
  }

  async openNode(id: string): Promise<void> {
    await this.node(id).click()
    await expect(this.nodeDialog()).toBeVisible()
  }

  /** Below `md` the dialog splits details and chat into tabs. */
  async openNodeChatTab(): Promise<void> {
    if (this.viewport().width >= 768) return
    await this.nodeDialog().getByTestId('node-chat-tab').click()
  }

  nodeChat(): Locator {
    return this.page.getByTestId('node-chat')
  }

  nodeAssistantTurns(): Locator {
    return this.nodeChat().locator(
      '[data-testid="node-chat-message"][data-role="assistant"]',
    )
  }

  lastNodeAssistant(): Locator {
    return this.nodeAssistantTurns().last()
  }

  /* ---------------------------------------------------------------------- */
  /* Downloads and storage                                                   */
  /* ---------------------------------------------------------------------- */

  /** Run `action` and return the download it triggers. */
  async download(action: () => Promise<void>): Promise<Download> {
    const [download] = await Promise.all([
      this.page.waitForEvent('download'),
      action(),
    ])
    return download
  }

  async readStorage(key: string): Promise<string | null> {
    return this.page.evaluate((storageKey) => localStorage.getItem(storageKey), key)
  }

  async readJson<T>(key: string): Promise<T | null> {
    const raw = await this.readStorage(key)
    if (raw === null) return null
    try {
      return JSON.parse(raw) as T
    } catch {
      // Corrupt storage is a valid state to observe while polling.
      return null
    }
  }
}

/** Per-test hermetic mock + app driver. */
export const test = base.extend<{
  mock: MockServer
  app: AppDriver
  coverage: void
}>({
  /**
   * Auto fixture: native V8 coverage per page, active only for
   * `pnpm coverage:e2e` (`COVERAGE=1`). It wraps the test so a failed test
   * still persists the coverage it produced.
   */
  coverage: [
    async ({ page }, use) => {
      if (!coverageEnabled()) {
        await use()
        return
      }
      await startPageCoverage(page)
      try {
        await use()
      } finally {
        await stopPageCoverage(page)
      }
    },
    { auto: true },
  ],
  mock: async ({ page, baseURL }, use) => {
    const mock = await createMock(page, baseURL ?? 'http://127.0.0.1:4173')
    await use(mock)
    const external = [...mock.externalRequests]
    await mock.close()
    expect(
      external,
      'the suite is hermetic: no external HTTP(S) request may leave the browser',
    ).toEqual([])
  },
  app: async ({ page, mock }, use) => {
    await use(new AppDriver(page, mock))
  },
})

export { expect }
