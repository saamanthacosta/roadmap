/**
 * Corrupt, stale and blocked storage.
 *
 * The store is deliberately defensive: bad JSON starts clean, an unknown
 * version never silently falls back to the legacy key, a legacy payload is
 * migrated in memory, and blocked writes degrade to in-memory sessions without
 * breaking chat or study tools.
 */
import { CHAT_SESSIONS_STORAGE_KEY, LEGACY_CHAT_SESSIONS_STORAGE_KEY } from '../src/lib/chat/sessions'
import { sampleRoadmap } from '../src/test/fixtures'
import { en } from './support/copy'
import { expect, test, roadmapSession } from './support/app'
import { legacySessionsPayload } from './support/seed'

const questionCardsJson = JSON.stringify({
  cards: [
    {
      id: 'blocked-question',
      prompt: 'Does blocked storage stop practice?',
      kind: 'input',
      answer: 'no',
    },
  ],
})

test.describe('storage failures', () => {
  test('corrupt v2 JSON starts clean and chat still works', async ({ app }) => {
    await app.start({ rawSessionsV2: '{ this is not json' })

    await expect(app.page.getByTestId('chat-empty')).toBeVisible()
    await app.openSidebar()
    await expect(app.sidebar().getByTestId('sidebar-empty')).toHaveText(
      en('sidebar.empty'),
    )
    await app.closeSidebar()

    app.mock.text(JSON.stringify(sampleRoadmap))
    await app.send('Learn Rust')
    await app.expectPhase('ready')

    await expect
      .poll(async () => {
        const stored = await app.readJson<{ version?: number; sessions?: unknown[] }>(
          CHAT_SESSIONS_STORAGE_KEY,
        )
        return stored?.version === 2 && stored.sessions?.length === 1
      })
      .toBe(true)
  })

  test('an unknown v2 version does not fall back to a legacy v1 payload', async ({
    app,
  }) => {
    const legacy = roadmapSession({ id: 'legacy-session' })
    await app.start({
      rawSessionsV2: JSON.stringify({
        version: 99,
        sessions: [roadmapSession({ id: 'future-session' })],
        activeId: 'future-session',
      }),
      rawSessionsV1: legacySessionsPayload([legacy], 'legacy-session'),
    })

    await expect(app.page.getByTestId('chat-empty')).toBeVisible()
    await app.openSidebar()
    await expect(app.sidebar().getByTestId('sidebar-session-item')).toHaveCount(0)
    await expect(app.sidebar().getByTestId('sidebar-empty')).toBeVisible()
  })

  test('migrates a legacy v1 payload into v2 without rewriting v1', async ({ app }) => {
    const legacy = roadmapSession({ id: 'legacy-session', prompt: 'Learn Rust' })
    const rawV1 = legacySessionsPayload([legacy], 'legacy-session')
    await app.start({ rawSessionsV1: rawV1 })

    await app.openSidebar()
    await expect(app.sessionItem('legacy-session')).toBeVisible()
    await expect(app.page.getByTestId('chat-transcript')).toContainText('Learn Rust')

    await expect
      .poll(async () => {
        const stored = await app.readJson<{ version?: number; sessions?: Array<{ id: string }> }>(
          CHAT_SESSIONS_STORAGE_KEY,
        )
        return stored?.version === 2 && stored.sessions?.[0]?.id === 'legacy-session'
      })
      .toBe(true)

    expect(await app.readStorage(LEGACY_CHAT_SESSIONS_STORAGE_KEY)).toBe(rawV1)
  })

  test('blocked writes warn in every surface while chat and study stay usable', async ({
    app,
  }) => {
    await app.start({
      blockWrites: true,
      sessions: [roadmapSession({ id: 'session-rust' })],
      activeId: 'session-rust',
    })

    await app.openSidebar()
    await expect(app.sidebar().getByTestId('sidebar-storage-warning')).toHaveText(
      en('sidebar.persistenceWarning'),
    )
    await app.closeSidebar()

    await app.openSettings()
    await expect(app.page.getByTestId('settings-storage-notice')).toHaveText(
      en('settings.storageBlocked'),
    )
    await app.closeSettings()

    await app.openStudyTools()
    await expect(app.studyTools().getByTestId('study-storage-warning')).toHaveText(
      en('study.storageWarning'),
    )
    await app.closeStudyTools()

    // In-memory chat still streams and settles.
    app.mock.text(JSON.stringify(sampleRoadmap))
    await app.send('Learn Rust')
    await app.expectPhase('ready')

    // In-memory study generation still produces and shows the artifact.
    app.mock.text(questionCardsJson)
    await app.generateArtifact('question-cards')
    await expect(
      app.artifactPanel('question-cards').getByTestId('question-card'),
    ).toHaveAttribute('data-question-id', 'blocked-question')

    // Nothing was persisted while writes are blocked.
    const stored = await app.readJson<{ sessions?: Array<{ messages?: unknown[] }> }>(
      CHAT_SESSIONS_STORAGE_KEY,
    )
    expect(stored?.sessions?.[0]?.messages?.length).toBe(2)
  })
})
