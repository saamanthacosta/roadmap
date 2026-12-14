/**
 * Session list: create, select, rename, confirmed delete, persistence and the
 * abort-on-switch contract.
 *
 * Storage writes are debounced by the app (250 ms), so persistence assertions
 * poll the versioned key instead of sleeping.
 */
import type { ChatSession } from '../src/lib/chat/sessions'
import { CHAT_SESSIONS_STORAGE_KEY } from '../src/lib/chat/sessions'
import { sampleRoadmap } from '../src/test/fixtures'
import { en } from './support/copy'
import { expect, test, roadmapSession } from './support/app'

function storedSessions(app: { readJson: <T>(key: string) => Promise<T | null> }) {
  return app.readJson<{ sessions: ChatSession[]; activeId: string | null }>(
    CHAT_SESSIONS_STORAGE_KEY,
  )
}

test.describe('sessions', () => {
  test('creates a draft, lists it after the first turn and restores it on reload', async ({
    app,
  }) => {
    await app.start()
    await app.openSidebar()
    await expect(app.sidebar().getByTestId('sidebar-session-item')).toHaveCount(0)

    await app.newSession()
    await expect(app.page.getByTestId('chat-empty')).toBeVisible()
    // Drafts stay out of the list until they own a user turn.
    await app.openSidebar()
    await expect(app.sidebar().getByTestId('sidebar-session-item')).toHaveCount(0)
    await app.closeSidebar()

    app.mock.text(JSON.stringify(sampleRoadmap))
    await app.send('Learn Go')
    await app.expectPhase('ready')

    await app.openSidebar()
    await expect(app.sidebar().getByTestId('sidebar-session-item')).toHaveCount(1)
    await expect(app.sidebar().getByTestId('sidebar-session-item')).toContainText(
      'Learn Go',
    )

    await expect
      .poll(async () => (await storedSessions(app))?.sessions.length)
      .toBe(1)

    await app.reload()
    await app.openSidebar()
    await expect(app.sidebar().getByTestId('sidebar-session-item')).toHaveCount(1)
    await expect(app.page.getByTestId('chat-transcript')).toContainText('Learn Go')
  })

  test('selects isolated transcripts and renames a session across reloads', async ({
    app,
  }) => {
    const first = roadmapSession({ id: 'session-a', prompt: 'Learn Rust' })
    const second = roadmapSession({
      id: 'session-b',
      title: 'Learn Python',
      prompt: 'Learn Python',
      createdAt: 1_700_000_200_000,
    })
    await app.start({ sessions: [first, second], activeId: 'session-a' })

    await expect(app.page.getByTestId('chat-transcript')).toContainText('Learn Rust')
    await expect(app.page.getByTestId('chat-transcript')).not.toContainText(
      'Learn Python',
    )

    await app.selectSession('session-b')
    await expect(app.page.getByTestId('chat-transcript')).toContainText('Learn Python')
    await expect(app.page.getByTestId('chat-transcript')).not.toContainText(
      'Learn Rust',
    )

    await app.renameSession('session-b', 'Python path')
    await expect(app.sessionItem('session-b')).toContainText('Python path')
    await expect
      .poll(async () =>
        (await storedSessions(app))?.sessions.find(
          (session) => session.id === 'session-b',
        )?.title,
      )
      .toBe('Python path')

    await app.reload()
    await app.openSidebar()
    await expect(app.sessionItem('session-b')).toContainText('Python path')
  })

  test('cancels and confirms delete with persistence', async ({ app }) => {
    const first = roadmapSession({ id: 'session-a' })
    const second = roadmapSession({
      id: 'session-b',
      title: 'Second',
      createdAt: 1_700_000_200_000,
    })
    await app.start({ sessions: [first, second], activeId: 'session-a' })

    await app.askDeleteSession('session-a')
    const confirm = app.sessionItem('session-a').getByTestId('sidebar-delete-confirm')
    await expect(confirm).toContainText(en('sidebar.deleteConfirmTitle'))
    await expect(confirm).toContainText(
      en('sidebar.deleteConfirmBody', { title: 'Learn Rust' }),
    )
    await confirm.getByTestId('sidebar-delete-cancel-button').click()
    await expect(app.sessionItem('session-a')).toBeVisible()

    await app.deleteSession('session-a')
    // Confirming a delete also closes the mobile drawer.
    await app.openSidebar()
    await expect(app.sessionItem('session-a')).toHaveCount(0)
    await expect(app.sessionItem('session-b')).toBeVisible()

    await expect
      .poll(async () =>
        (await storedSessions(app))?.sessions.some(
          (session) => session.id === 'session-a',
        ),
      )
      .toBe(false)

    await app.reload()
    await app.openSidebar()
    await expect(app.sessionItem('session-a')).toHaveCount(0)
    await expect(app.sessionItem('session-b')).toBeVisible()
  })

  test('switching sessions mid-stream aborts and settles the partial on the source', async ({
    app,
  }) => {
    const first = roadmapSession({ id: 'session-a', prompt: 'Learn Rust' })
    const second = roadmapSession({
      id: 'session-b',
      title: 'Learn Python',
      prompt: 'Learn Python',
      createdAt: 1_700_000_200_000,
    })
    await app.start({ sessions: [first, second], activeId: 'session-a' })

    const plan = app.mock.stream(
      ['The roadmap begins ', 'with ownership, ', 'then borrowing.'],
      { holds: { parked: 2 }, delayMs: 2 },
    )
    await app.send('Expand the first step')
    await plan.gate('parked').reached

    await app.selectSession('session-b')
    await expect(app.page.getByTestId('chat-transcript')).toContainText('Learn Python')

    // The source session keeps the partial reply as a stopped turn.
    await expect
      .poll(async () => {
        const stored = await storedSessions(app)
        const source = stored?.sessions.find((session) => session.id === 'session-a')
        return source?.messages.at(-1)?.streamStatus
      })
      .toBe('stopped')

    const stored = await storedSessions(app)
    const partial = stored?.sessions
      .find((session) => session.id === 'session-a')
      ?.messages.at(-1)
    expect(partial?.content).toContain('The roadmap begins')

    await app.selectSession('session-a')
    await app.expectPhase('stopped')
    await expect(app.lastAssistant().getByTestId('chat-raw-reply')).toContainText(
      'The roadmap begins',
    )
  })
})
