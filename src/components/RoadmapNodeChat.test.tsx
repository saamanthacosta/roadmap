import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import RoadmapNodeChat from './RoadmapNodeChat'
import { renderWithProviders, screen, waitFor } from '../test/render'
import { compatibleSettings, sampleRoadmap } from '../test/fixtures'
import { expectNoA11yViolations } from '../test/a11y'

/** A response that emits one SSE token and then stays open until aborted. */
function openSseResponse(token: string): Response {
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(
        encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: token } }] })}\n\n`),
      )
    },
  })
  return { ok: true, status: 200, body } as unknown as Response
}

function Harness() {
  const [messages, setMessages] = useState<React.ComponentProps<typeof RoadmapNodeChat>['messages']>([])
  return (
    <RoadmapNodeChat
      roadmap={sampleRoadmap}
      node={sampleRoadmap.nodes[1]}
      settings={compatibleSettings}
      isConfigured
      messages={messages}
      onMessagesChange={setMessages}
      onOpenSettings={vi.fn()}
    />
  )
}

describe('RoadmapNodeChat', () => {
  it('fills the composer from a starter question', async () => {
    const { user, container } = renderWithProviders(
      <RoadmapNodeChat
        roadmap={sampleRoadmap}
        node={sampleRoadmap.nodes[0]}
        settings={compatibleSettings}
        isConfigured
        messages={[]}
        onMessagesChange={vi.fn()}
        onOpenSettings={vi.fn()}
      />,
    )

    await expectNoA11yViolations(container, { name: 'node-chat/default' })

    const starter = screen.getAllByTestId('node-chat-starter-button')[0]
    await user.click(starter)

    expect(screen.getByTestId('node-chat-input')).toHaveValue(starter.textContent)
    expect(screen.getByTestId('node-chat-send-button')).toBeEnabled()
  })

  it('sends a scoped message and stops the stream', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => openSseResponse('Ownership is unique.')))
    const { user, container } = renderWithProviders(<Harness />)

    await user.type(screen.getByTestId('node-chat-input'), 'Explain ownership{Enter}')

    expect(await screen.findByTestId('node-chat-stop-button')).toBeInTheDocument()
    expect(screen.getByText('Explain ownership')).toBeInTheDocument()
    expect(screen.getByText('Ownership is unique.')).toBeInTheDocument()
    await expectNoA11yViolations(container, { name: 'node-chat/streaming' })

    await user.click(screen.getByTestId('node-chat-stop-button'))
    await waitFor(() => {
      expect(screen.getByTestId('node-chat-send-button')).toBeInTheDocument()
    })
    expect(screen.getByTestId('stream-status')).toHaveAttribute('data-phase', 'stopped')
  })

  it('shows the unconfigured notice instead of enabling send', async () => {
    const { container } = renderWithProviders(
      <RoadmapNodeChat
        roadmap={sampleRoadmap}
        node={sampleRoadmap.nodes[0]}
        settings={{ ...compatibleSettings, providerId: 'openai', apiKey: '' }}
        isConfigured={false}
        messages={[]}
        onMessagesChange={vi.fn()}
        onOpenSettings={vi.fn()}
      />,
    )

    expect(screen.getByTestId('node-chat-unconfigured')).toBeInTheDocument()
    expect(screen.getByTestId('node-chat-input')).toBeDisabled()
    await expectNoA11yViolations(container, { name: 'node-chat/unconfigured' })
  })
})
