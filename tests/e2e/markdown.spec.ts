/**
 * Assistant prose Markdown in both chats.
 *
 * Step-chat replies and the main-chat readable fallback both go through
 * `BaseMarkdown`. These tests prove the formatted DOM (strong, inline code,
 * fenced code with language label, lists and links) renders in the real
 * production bundle, while user turns stay plain text.
 */
import type { Locator } from '@playwright/test'
import { expect, test, roadmapSession } from './support/app'

/** Assistant reply covering every formatting kind the chats must render. */
const markdownReply = [
  '**Why ownership matters** with `inline code`.',
  '',
  '- First point',
  '- Second point',
  '',
  '```python',
  'def greet(name):',
  '    return name',
  '```',
  '',
  'Read [the guide](https://example.com/guide).',
].join('\n')

/** Markdown syntax the user types; it must stay literal in user turns. */
const rawUserText = '**not bold** and `not code`'

async function expectFormattedMarkdown(scope: Locator): Promise<void> {
  const strong = scope.locator('strong', { hasText: 'Why ownership matters' })
  await expect(strong).toBeVisible()
  await expect(strong).toHaveText('Why ownership matters')

  await expect(scope.locator('p code', { hasText: 'inline code' })).toHaveText(
    'inline code',
  )

  const items = scope.locator('ul li')
  await expect(items).toHaveCount(2)
  await expect(items.nth(0)).toHaveText('First point')
  await expect(items.nth(1)).toHaveText('Second point')

  const codeBlock = scope.locator('pre code.language-python')
  await expect(codeBlock).toBeVisible()
  await expect(codeBlock).toContainText('def greet(name):')
  await expect(scope.locator('span').filter({ hasText: /^python$/ })).toBeVisible()

  const link = scope.getByRole('link', { name: 'the guide' })
  await expect(link).toHaveAttribute('href', 'https://example.com/guide')
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
}

test.describe('Markdown replies', () => {
  test('step chat renders assistant Markdown and keeps the user turn plain', async ({
    app,
  }) => {
    await app.start({ sessions: [roadmapSession()] })
    app.mock.text(markdownReply)

    await app.openNode('ownership')
    await app.openNodeChatTab()
    const chat = app.nodeChat()
    const input = chat.getByTestId('node-chat-input')

    await input.fill(rawUserText)
    await input.press('Enter')

    await expect(chat.getByTestId('node-chat-send-button')).toBeVisible()
    await expect(app.nodeAssistantTurns()).toHaveCount(1)
    await expectFormattedMarkdown(app.lastNodeAssistant())

    const userTurn = chat.locator(
      '[data-testid="node-chat-message"][data-role="user"]',
    )
    await expect(userTurn).toContainText(rawUserText)
    await expect(userTurn.locator('strong')).toHaveCount(0)
    await expect(userTurn.locator('code')).toHaveCount(0)
  })

  test('main chat renders assistant prose Markdown in the invalid-reply fallback', async ({
    app,
  }) => {
    await app.start()
    app.mock.text(markdownReply)

    await app.send(rawUserText)
    await app.expectPhase('invalid')

    const assistant = app.lastAssistant()
    await expectFormattedMarkdown(assistant)
    await expect(assistant.getByTestId('turn-warning')).toBeVisible()
    await expect(assistant.getByTestId('chat-raw-reply')).toContainText(
      '**Why ownership matters**',
    )

    const userTurn = app.userTurns().last()
    await expect(userTurn).toContainText(rawUserText)
    await expect(userTurn.locator('strong')).toHaveCount(0)
    await expect(userTurn.locator('code')).toHaveCount(0)
  })
})
