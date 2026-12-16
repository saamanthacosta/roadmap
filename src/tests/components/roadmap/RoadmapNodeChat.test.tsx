import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import RoadmapNodeChat from '@/components/roadmap/RoadmapNodeChat'
import { act, renderWithProviders, screen, waitFor } from '@/tests/render'
import { compatibleSettings, sampleRoadmap } from '@/tests/fixtures'
import { expectNoA11yViolations } from '@/tests/a11y'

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

function ControlledChat({ visible = true }: { visible?: boolean }) {
  return (
    <RoadmapNodeChat
      roadmap={sampleRoadmap}
      node={sampleRoadmap.nodes[1]}
      settings={compatibleSettings}
      isConfigured
      messages={[]}
      onMessagesChange={vi.fn()}
      onOpenSettings={vi.fn()}
      visible={visible}
    />
  )
}

/** jsdom reports scrollHeight 0; let a test drive the measured content height. */
function stubScrollHeight(element: HTMLElement, get: () => number) {
  Object.defineProperty(element, 'scrollHeight', {
    configurable: true,
    get,
  })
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

  it('accepts direct typing without a starter and toggles Send', async () => {
    const { user } = renderWithProviders(<ControlledChat />)
    const input = screen.getByTestId('node-chat-input')
    const send = screen.getByTestId('node-chat-send-button')

    expect(send).toBeDisabled()

    await user.type(input, 'Why does this step matter?')
    expect(input).toHaveValue('Why does this step matter?')
    expect(send).toBeEnabled()

    await user.clear(input)
    expect(send).toBeDisabled()

    await user.type(input, 'Line one{Shift>}{Enter}{/Shift}Line two')
    expect(input).toHaveValue('Line one\nLine two')
    expect(send).toBeEnabled()
  })

  it('keeps a starter-filled draft editable before sending', async () => {
    const { user } = renderWithProviders(<ControlledChat />)
    const starter = screen.getAllByTestId('node-chat-starter-button')[0]

    await user.click(starter)
    const input = screen.getByTestId('node-chat-input')
    expect(input).toHaveValue(starter.textContent)

    await user.type(input, ' in simple terms')
    expect(input).toHaveValue(`${starter.textContent} in simple terms`)
    expect(screen.getByTestId('node-chat-send-button')).toBeEnabled()
  })

  it('leaves a hidden composer unmeasured and measures it once visible', async () => {
    let scrollHeight = 0
    const view = renderWithProviders(<ControlledChat visible={false} />)
    const input = screen.getByTestId('node-chat-input')
    stubScrollHeight(input, () => scrollHeight)

    // A display:none mount reports 0; it must not pin the textarea to 0px.
    expect(input.style.height).toBe('')

    scrollHeight = 36
    view.rerender(<ControlledChat visible />)
    await waitFor(() => expect(input.style.height).toBe('36px'))
  })

  it('grows the composer with its content, caps at 120px and resets when cleared', async () => {
    let scrollHeight = 36
    const { user } = renderWithProviders(<ControlledChat />)
    const input = screen.getByTestId('node-chat-input')
    stubScrollHeight(input, () => scrollHeight)

    scrollHeight = 60
    await user.type(input, 'a')
    expect(input.style.height).toBe('60px')

    scrollHeight = 300
    await user.type(input, 'b')
    expect(input.style.height).toBe('120px')

    scrollHeight = 36
    await user.clear(input)
    expect(input.style.height).toBe('36px')
  })

  it('re-measures when its rendered width changes', async () => {
    let scrollHeight = 36
    let observerCallback: ResizeObserverCallback | undefined
    class FakeResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        observerCallback = callback
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)

    renderWithProviders(<ControlledChat />)
    const input = screen.getByTestId('node-chat-input')
    stubScrollHeight(input, () => scrollHeight)
    expect(input.style.height).toBe('')

    act(() => observerCallback?.([], {} as ResizeObserver))
    expect(input.style.height).toBe('36px')

    scrollHeight = 72
    act(() => observerCallback?.([], {} as ResizeObserver))
    expect(input.style.height).toBe('72px')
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
