/**
 * Roadmap graph, node dialog and the node-scoped chat.
 *
 * The graph is rendered from a settled stored roadmap, so these tests seed the
 * session instead of streaming a graph first. Exports run through the real
 * html-to-image/JPEG/PDF path and assert the downloaded file name.
 */
import { sampleRoadmap } from '@tests/unit/fixtures'
import { en } from './support/copy'
import { expect, test, roadmapSession } from './support/app'

test.describe('roadmap', () => {
  test('renders the stored graph with nodes and prerequisite edges', async ({ app }) => {
    await app.start({ sessions: [roadmapSession()] })

    const graph = app.graph()
    await expect(graph).toBeVisible()
    await expect(graph).toContainText(sampleRoadmap.title)
    await expect(graph).toContainText(
      en('roadmap.steps', { count: sampleRoadmap.nodes.length }),
    )
    await expect(app.page.getByTestId('roadmap-node')).toHaveCount(3)
    await expect(app.page.getByTestId('roadmap-edge')).toHaveCount(2)

    // SVG hit paths have a transparent stroke, so "attached" is the meaningful
    // check; Playwright's visibility heuristic treats them as unpainted.
    await expect(
      graph.getByRole('img', {
        name: en('roadmap.edgeAriaLabel', {
          from: 'Rust basics',
          to: 'Ownership and borrowing',
        }),
      }),
    ).toBeAttached()
    await expect(
      graph.getByRole('img', {
        name: en('roadmap.edgeAriaLabel', {
          from: 'Ownership and borrowing',
          to: 'Async Rust',
        }),
      }),
    ).toBeAttached()
  })

  test('node dialog shows details, resources and prerequisites', async ({ app }) => {
    await app.start({ sessions: [roadmapSession()] })

    await app.openNode('ownership')
    const dialog = app.nodeDialog()
    await expect(dialog).toContainText('Ownership and borrowing')
    await expect(dialog).toContainText(
      'Move semantics, references and lifetimes.',
    )
    await expect(dialog).toContainText(en('dialog.resources'))
    await expect(dialog).toContainText(en('dialog.none'))
    await expect(
      dialog.locator('[data-testid="node-prerequisite-item"]'),
    ).toHaveAttribute('data-node-id', 'rust-basics')
    await expect(dialog).toContainText('Rust basics')

    if (app.viewport().width < 768) {
      await expect(dialog.getByTestId('node-details-tab')).toBeVisible()
      await expect(dialog.getByTestId('node-chat-tab')).toBeVisible()
    } else {
      await expect(dialog.getByTestId('node-chat')).toBeVisible()
    }

    await app.page.getByTestId('node-close-button').click()
    await expect(dialog).toBeHidden()
    await expect(app.node('ownership')).toBeFocused()
  })

  test('starting nodes say they have no prerequisites and Escape closes the dialog', async ({
    app,
  }) => {
    await app.start({ sessions: [roadmapSession()] })

    await app.openNode('rust-basics')
    await expect(app.nodeDialog().getByTestId('node-no-prerequisites')).toHaveText(
      en('dialog.noPrerequisites'),
    )
    await app.page.keyboard.press('Escape')
    await expect(app.nodeDialog()).toBeHidden()
    await expect(app.node('rust-basics')).toBeFocused()
  })

  test('node chat streams growing text and stops on request', async ({ app }) => {
    await app.start({ sessions: [roadmapSession()] })
    const plan = app.mock.stream(
      ['First part. ', 'Second part. ', 'Third part.'],
      { holds: { one: 0, two: 1, three: 2 }, delayMs: 2 },
    )

    await app.openNode('ownership')
    await app.openNodeChatTab()
    const chat = app.nodeChat()
    await expect(chat).toBeVisible()
    const input = chat.getByTestId('node-chat-input')

    // A starter suggestion fills the composer and moves focus to it.
    await chat.getByTestId('node-chat-starter-button').first().click()
    await expect(input).toHaveValue(en('nodeChat.starterExplain'))
    await expect(input).toBeFocused()

    // Enter sends the queued request without clicking the Send button.
    await input.press('Enter')
    await expect(chat.getByTestId('node-chat-stop-button')).toBeVisible()

    await plan.gate('one').reached
    await expect(
      app.lastNodeAssistant().getByTestId('stream-status'),
    ).toHaveAttribute('data-phase', 'thinking')

    plan.gate('one').release()
    await plan.gate('two').reached
    // The partial text is visible before the next frame arrives.
    await expect(app.lastNodeAssistant()).toContainText('First part.')
    await expect(app.lastNodeAssistant()).not.toContainText('Second part.')

    plan.gate('two').release()
    await plan.gate('three').reached
    await expect(app.lastNodeAssistant()).toContainText('First part. Second part.')
    await expect(app.lastNodeAssistant()).not.toContainText('Third part.')

    await chat.getByTestId('node-chat-stop-button').click()
    await expect(
      app.lastNodeAssistant().getByTestId('stream-status'),
    ).toHaveAttribute('data-phase', 'stopped')
    await expect(app.lastNodeAssistant()).toContainText(en('nodeChat.stopped'))
    await expect(app.lastNodeAssistant()).toContainText('First part.')
  })

  test('node chat composer accepts direct typing with a visible height', async ({ app }) => {
    await app.start({ sessions: [roadmapSession()] })

    await app.openNode('ownership')
    await app.openNodeChatTab()
    const chat = app.nodeChat()
    const input = chat.getByTestId('node-chat-input')
    await expect(input).toBeVisible()

    // First paint: a real single-line height with no clipped placeholder.
    const firstPaint = await input.evaluate((element) => ({
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
    }))
    expect(firstPaint.clientHeight).toBeGreaterThanOrEqual(20)
    expect(firstPaint.scrollHeight).toBeLessThanOrEqual(firstPaint.clientHeight + 1)

    await input.click()
    await input.pressSequentially('Why does ownership matter?')
    await expect(input).toHaveValue('Why does ownership matter?')
    await expect(chat.getByTestId('node-chat-send-button')).toBeEnabled()

    // Shift+Enter inserts a newline and the composer grows up to its cap.
    await input.press('Shift+Enter')
    await input.pressSequentially('A second line')
    await expect(input).toHaveValue('Why does ownership matter?\nA second line')
    const grown = await input.boundingBox()
    expect(grown?.height ?? 0).toBeGreaterThan(firstPaint.clientHeight)
    expect(grown?.height ?? 0).toBeLessThanOrEqual(120)
  })

  test('exports the roadmap as JPEG and PDF', async ({ app }) => {
    await app.start({ sessions: [roadmapSession()] })

    const jpeg = await app.download(() =>
      app.page.getByTestId('roadmap-export-jpeg-button').click(),
    )
    expect(jpeg.suggestedFilename()).toBe('roadmap-learn-rust.jpeg')
    expect(await jpeg.path()).not.toBeNull()

    const pdf = await app.download(() =>
      app.page.getByTestId('roadmap-export-pdf-button').click(),
    )
    expect(pdf.suggestedFilename()).toBe('roadmap-learn-rust.pdf')
    expect(await pdf.path()).not.toBeNull()

    await expect(app.page.getByTestId('roadmap-export-status')).toContainText(
      en('roadmap.exportSuccess', { filename: 'roadmap-learn-rust.pdf' }),
    )
  })
})
