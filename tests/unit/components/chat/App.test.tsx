import { describe, expect, it, vi } from 'vitest'
import App from '@/components/chat/App'
import { renderWithProviders, screen, waitFor } from '@tests/unit/render'
import { compatibleSettings, settingsPayload } from '@tests/unit/fixtures'
import { LLM_SETTINGS_STORAGE_KEY } from '@/services/settings/llm-settings'
import { expectNoA11yViolations } from '@tests/unit/a11y'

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

/** A complete SSE response with one text frame followed by the done sentinel. */
function sseDoneResponse(content: string): Response {
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(
        encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`),
      )
      controller.enqueue(encoder.encode('data: [DONE]\n\n'))
      controller.close()
    },
  })
  return { ok: true, status: 200, body } as unknown as Response
}

function app() {
  return renderWithProviders(<App />, {
    storage: { [LLM_SETTINGS_STORAGE_KEY]: settingsPayload(compatibleSettings) },
  })
}

describe('App', () => {
  it('shows the empty state and fills the composer from an example', async () => {
    const { user, container } = app()

    expect(screen.getByTestId('chat-empty')).toBeInTheDocument()
    expect(screen.getByTestId('composer-input')).toHaveValue('')

    await expectNoA11yViolations(container, { name: 'app/empty-state' })

    const example = screen.getAllByTestId('chat-example-button')[0]
    await user.click(example)

    expect(screen.getByTestId('composer-input')).toHaveValue(example.textContent)
    expect(screen.getByTestId('composer-send-button')).toBeEnabled()
  })

  it('sends a prompt and stops the streaming reply', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => openSseResponse('Hello there')))
    const { user, container } = app()

    await user.type(screen.getByTestId('composer-input'), 'Learn Rust{Enter}')

    expect(await screen.findByTestId('composer-stop-button')).toBeInTheDocument()
    expect(screen.getAllByText('Learn Rust').length).toBeGreaterThan(0)
    expect(screen.getByTestId('stream-status')).toHaveAttribute(
      'data-phase',
      'drafting',
    )

    await expectNoA11yViolations(container, { name: 'app/streaming' })

    await user.click(screen.getByTestId('composer-stop-button'))
    await waitFor(() => {
      expect(screen.getByTestId('composer-send-button')).toBeInTheDocument()
    })
    expect(screen.getByTestId('stream-status')).toHaveAttribute('data-phase', 'stopped')
  })

  it('renders readable fallback prose as Markdown while keeping user text and raw reply intact', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        sseDoneResponse('**Why we use TestClient:** FastAPI ships `TestClient` for tests.'),
      ),
    )
    const { user, container } = app()

    await user.type(screen.getByTestId('composer-input'), '**Explain** `TestClient`{Enter}')
    expect(await screen.findByTestId('turn-warning')).toBeInTheDocument()

    const turns = screen.getAllByTestId('chat-message')
    const userTurn = turns.find((turn) => turn.dataset.role === 'user')
    const assistantTurn = turns.find((turn) => turn.dataset.role === 'assistant')

    expect(assistantTurn?.querySelector('strong')).toHaveTextContent('Why we use TestClient:')
    expect(assistantTurn?.querySelector('code')).toHaveTextContent('TestClient')
    expect(assistantTurn?.querySelector('[data-testid="chat-raw-reply"]')).toHaveTextContent(
      '**Why we use TestClient:**',
    )

    expect(userTurn).toHaveTextContent('**Explain** `TestClient`')
    expect(userTurn?.querySelector('strong')).toBeNull()
    expect(userTurn?.querySelector('code')).toBeNull()

    await expectNoA11yViolations(container, { name: 'app/invalid-markdown-fallback' })
  })

  it('warns when the selected provider needs a key', async () => {
    const { container } = renderWithProviders(<App />, {
      storage: {
        [LLM_SETTINGS_STORAGE_KEY]: settingsPayload({
          ...compatibleSettings,
          providerId: 'openai',
          apiKey: '',
        }),
      },
    })

    // The default provider is keyless (OpenAI-compatible); a key-required
    // provider is selected by seeding its settings instead.
    expect(screen.getByTestId('composer-unconfigured')).toBeInTheDocument()

    await expectNoA11yViolations(container, { name: 'app/composer-unconfigured' })
  })

  it('opens the settings modal from the header', async () => {
    const { user, container } = app()

    await user.click(screen.getByTestId('header-settings-button'))
    expect(screen.getByTestId('settings-dialog')).toHaveAttribute('open')

    await expectNoA11yViolations(container, { name: 'app/settings-open' })
  })
})
