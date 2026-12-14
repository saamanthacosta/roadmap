/**
 * Chat composer and stream states.
 *
 * Streaming tests use named hold points inside the mock SSE server: the test
 * waits until the server is parked before a chunk, asserts the phase currently
 * on screen, then releases the next chunk. That proves the UI advances through
 * the phases instead of only showing the final reply.
 */
import type { ChatSession } from '../src/lib/chat/sessions'
import { CHAT_SESSIONS_STORAGE_KEY } from '../src/lib/chat/sessions'
import { REFINING_CHARACTER_THRESHOLD } from '../src/lib/streaming/stream-phase'
import { sampleRoadmap } from '../src/test/fixtures'
import { en } from './support/copy'
import { expect, test, roadmapSession } from './support/app'

const roadmapJson = JSON.stringify(sampleRoadmap, null, 2)

/** A transcript tall enough that the chat area scrolls. */
function tallSession(): ChatSession {
  const session = roadmapSession()
  const extra = Array.from({ length: 15 }, (_, index) => ({
    role: 'user' as const,
    content: `Earlier question ${index}`,
  }))
  return {
    ...session,
    messages: [...session.messages, ...extra],
  }
}

test.describe('chat', () => {
  test('Enter sends while Shift+Enter inserts a newline', async ({ app }) => {
    await app.start()
    const plan = app.mock.text(JSON.stringify(sampleRoadmap))

    await app.type('First line')
    await app.composer().press('Shift+Enter')
    await app.composer().pressSequentially('Second line')
    await expect(app.composer()).toHaveValue('First line\nSecond line')
    await expect(app.page.getByTestId('chat-message')).toHaveCount(0)

    await app.composer().press('Enter')
    await expect(app.userTurns().last()).toContainText('First line')
    await expect(app.userTurns().last()).toContainText('Second line')
    await app.expectPhase('ready')

    const request = await plan.request
    const messages = (request.body as { messages?: Array<{ role: string; content: string }> })
      .messages
    expect(messages?.at(-1)).toEqual({
      role: 'user',
      content: 'First line\nSecond line',
    })
  })

  test('advances through thinking, drafting and refining before ready', async ({ app }) => {
    await app.start()
    const plan = app.mock.stream(roadmapJson, {
      chunkSize: 100,
      holds: { thinking: 0, drafting: 3, refining: 8 },
    })

    await app.send('Learn Rust')
    await plan.gate('thinking').reached
    await app.expectPhase('thinking')
    await expect(app.page.getByTestId('stream-status')).toHaveText(en('chat.thinking'))

    plan.gate('thinking').release()
    await plan.gate('drafting').reached
    await app.expectPhase('drafting')
    await expect(app.page.getByTestId('stream-status')).toHaveText(en('chat.drafting'))

    plan.gate('drafting').release()
    await plan.gate('refining').reached
    await app.expectPhase('refining')
    await expect(app.page.getByTestId('stream-status')).toHaveText(en('chat.refining'))

    plan.gate('refining').release()
    await app.expectPhase('ready')
    await expect(app.page.getByTestId('stream-status')).toHaveCount(0)
    await expect(app.graph()).toContainText(sampleRoadmap.title)
    expect(roadmapJson.length).toBeGreaterThan(REFINING_CHARACTER_THRESHOLD)
  })

  test('Stop keeps the partial reply on a stopped turn', async ({ app }) => {
    await app.start()
    const plan = app.mock.stream(roadmapJson, {
      chunkSize: 100,
      // Pause after the first frame so the stopped turn has a partial reply.
      holds: { first: 1 },
    })

    await app.send('Learn Rust')
    await plan.gate('first').reached
    await app.stopButton().click()
    await app.expectPhase('stopped')
    await expect(app.page.getByTestId('stream-status')).toHaveText(en('chat.stopped'))
    await expect(app.page.getByTestId('chat-raw-reply')).toBeVisible()

    // Persistence is debounced, so poll instead of reading once.
    const storedTurn = async () =>
      (
        await app.readJson<{ sessions: ChatSession[] }>(CHAT_SESSIONS_STORAGE_KEY)
      )?.sessions[0]?.messages.at(-1)

    await expect.poll(async () => (await storedTurn())?.streamStatus).toBe('stopped')
    const turn = await storedTurn()
    expect(turn?.role).toBe('assistant')
    expect(turn?.content.length ?? 0).toBeGreaterThan(0)
  })

  test('shows the warning and raw reply for a non-roadmap answer', async ({ app }) => {
    await app.start()
    app.mock.text('This is a plain sentence, not a roadmap.')

    await app.send('Hello')
    await app.expectPhase('invalid')
    await expect(app.page.getByTestId('turn-warning')).toContainText(
      en('chat.warningTitle'),
    )
    await expect(app.page.getByTestId('chat-raw-reply')).toContainText(
      'This is a plain sentence, not a roadmap.',
    )
  })

  test('shows the off-topic notice and the model sentence', async ({ app }) => {
    await app.start()
    const sentence = 'I can only build study roadmaps, not weather forecasts.'
    app.mock.text(`OFF_TOPIC: ${sentence}`)

    await app.send('What is the weather?')
    await app.expectPhase('off-topic')
    const notice = app.page.getByTestId('turn-off-topic')
    await expect(notice).toContainText(en('chat.offTopicTitle'))
    await expect(notice).toContainText(sentence)
    await expect(app.page.getByTestId('chat-raw-reply')).toContainText(sentence)
  })

  test('maps 401, 429 and connection failures to actionable hints', async ({ app }) => {
    await app.start()

    app.mock.http(401, 'Unauthorized: invalid api key')
    await app.send('First')
    await app.expectPhase('error')
    await expect(app.page.getByTestId('turn-error')).toHaveAttribute(
      'data-hint',
      'auth',
    )
    await expect(app.page.getByTestId('turn-error')).toContainText(
      en('chat.errorHint.auth'),
    )
    await expect(app.page.getByTestId('turn-settings-button')).toBeVisible()

    app.mock.http(429, 'Rate limit exceeded')
    await app.send('Second')
    await expect(app.lastAssistant().getByTestId('turn-error')).toHaveAttribute(
      'data-hint',
      'rate-limit',
    )
    await expect(app.lastAssistant().getByTestId('turn-error')).toContainText(
      en('chat.errorHint.rateLimit'),
    )

    app.mock.network()
    await app.send('Third')
    await expect(app.lastAssistant().getByTestId('turn-error')).toHaveAttribute(
      'data-hint',
      'network',
    )
    await expect(app.lastAssistant().getByTestId('turn-error')).toContainText(
      en('chat.errorHint.network'),
    )
  })

  test('a dropped mid-stream connection keeps the partial reply', async ({ app }) => {
    await app.start()
    app.mock.abortMidStream(['Rust is a ', 'systems language ', 'with ownership.'], {
      delayMs: 2,
    })

    await app.send('Learn Rust')
    await expect(app.lastAssistant().getByTestId('turn-error')).toHaveAttribute(
      'data-hint',
      'network',
    )
    await expect(app.lastAssistant().getByTestId('chat-raw-reply')).toContainText(
      'Rust is a',
    )
  })

  test('resumes auto-scroll on send and stops following after a manual scroll', async ({
    app,
  }) => {
    await app.start({ sessions: [tallSession()] })

    const transcript = app.page.getByTestId('chat-transcript')
    await expect
      .poll(async () =>
        transcript.evaluate(
          (element) =>
            element.scrollHeight - element.scrollTop - element.clientHeight,
        ),
      )
      .toBeLessThanOrEqual(120)

    const plan = app.mock.stream(roadmapJson, {
      chunkSize: 100,
      holds: { parked: 0 },
    })
    await app.send('More Rust')
    await plan.gate('parked').reached

    // Scroll to the top; the app must keep the reading position from now on.
    await transcript.evaluate((element) => {
      element.scrollTop = 0
      element.dispatchEvent(new Event('scroll', { bubbles: true }))
    })
    const topBefore = await transcript.evaluate((element) => element.scrollTop)

    await plan.gate('parked').release()
    await app.expectPhase('ready')
    const topAfter = await transcript.evaluate((element) => element.scrollTop)
    expect(topAfter).toBeLessThanOrEqual(topBefore + 5)
  })

  test('keeps step sizes per session and sends the matching prompt range', async ({
    app,
  }) => {
    const first = roadmapSession({ id: 'session-a', title: 'First' })
    const second = roadmapSession({
      id: 'session-b',
      title: 'Second',
      createdAt: 1_700_000_200_000,
    })
    await app.start({ sessions: [first, second], activeId: 'session-a' })

    const detailed = app.page.locator(
      '[data-testid="composer-step-size-option"][data-size="detailed"]',
    )
    const auto = app.page.locator(
      '[data-testid="composer-step-size-option"][data-size="auto"]',
    )
    await detailed.click()
    await expect(detailed).toHaveAttribute('aria-pressed', 'true')

    await expect
      .poll(async () => {
        const stored = await app.readJson<{ sessions: ChatSession[] }>(
          CHAT_SESSIONS_STORAGE_KEY,
        )
        return stored?.sessions.find((session) => session.id === 'session-a')
          ?.stepSize
      })
      .toBe('detailed')

    await app.selectSession('session-b')
    await expect(auto).toHaveAttribute('aria-pressed', 'true')
    await expect(detailed).toHaveAttribute('aria-pressed', 'false')

    await app.selectSession('session-a')
    await expect(detailed).toHaveAttribute('aria-pressed', 'true')

    const plan = app.mock.text(JSON.stringify(sampleRoadmap))
    await app.send('Add async')
    await expect(app.lastAssistant().getByTestId('roadmap-graph')).toBeVisible()

    const request = await plan.request
    const messages = (request.body as { messages?: Array<{ role: string; content: string }> })
      .messages
    const system = messages?.find((message) => message.role === 'system')
    expect(system?.content).toContain('Cover the topic as 13 to 20 ordered nodes')
  })
})
