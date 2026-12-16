import { describe, expect, it, vi } from 'vitest'
import RoadmapNodeDialog from '@/components/roadmap/RoadmapNodeDialog'
import type { RoadmapNode } from '@/types/roadmap'
import { renderWithProviders, screen, within } from '@tests/unit/render'
import { sampleRoadmap, sampleSettings } from '@tests/unit/fixtures'
import { expectNoA11yViolations } from '@tests/unit/a11y'

function dialog(node: RoadmapNode | null = sampleRoadmap.nodes[1]) {
  return (
    <RoadmapNodeDialog
      roadmap={sampleRoadmap}
      node={node ?? undefined}
      settings={sampleSettings}
      isConfigured
      nodeMessages={[]}
      onNodeMessagesChange={vi.fn()}
      onOpenSettings={vi.fn()}
      onClose={vi.fn()}
    />
  )
}

describe('RoadmapNodeDialog', () => {
  it('opens with details and lists direct prerequisites', async () => {
    const { container } = renderWithProviders(dialog())

    const element = screen.getByTestId('node-dialog')
    expect(element).toHaveAttribute('open')
    expect(screen.getByTestId('node-details-panel')).toHaveTextContent(
      'Move semantics, references and lifetimes.',
    )
    expect(screen.getAllByTestId('node-prerequisite-item')).toHaveLength(1)
    expect(screen.getByTestId('node-prerequisite-item')).toHaveAttribute(
      'data-node-id',
      'rust-basics',
    )
    await expectNoA11yViolations(container, { name: 'node-dialog/details' })
  })

  it('switches to the chat tab', async () => {
    const { user, container } = renderWithProviders(dialog())

    expect(screen.getByTestId('node-details-tab')).toHaveAttribute('aria-selected', 'true')
    await user.click(screen.getByTestId('node-chat-tab'))

    expect(screen.getByTestId('node-chat-tab')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('node-details-tab')).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByTestId('node-chat')).toBeInTheDocument()
    await expectNoA11yViolations(container, { name: 'node-dialog/chat-tab' })
  })

  it('moves between tabs with the arrow keys and Home/End', async () => {
    const { user } = renderWithProviders(dialog())

    const details = screen.getByTestId('node-details-tab')
    const chat = screen.getByTestId('node-chat-tab')
    details.focus()

    await user.keyboard('{ArrowRight}')
    expect(chat).toHaveFocus()
    expect(chat).toHaveAttribute('aria-selected', 'true')

    await user.keyboard('{Home}')
    expect(details).toHaveFocus()
    expect(details).toHaveAttribute('aria-selected', 'true')

    await user.keyboard('{End}')
    expect(chat).toHaveFocus()
    expect(chat).toHaveAttribute('tabindex', '0')
    expect(details).toHaveAttribute('tabindex', '-1')
  })

  it('accepts direct typing in the side-by-side panel without remounting', async () => {
    const { user } = renderWithProviders(dialog())
    const input = screen.getByTestId('node-chat-input')

    await user.click(input)
    await user.keyboard('Why now?')

    expect(input).toHaveValue('Why now?')
    expect(screen.getByTestId('node-chat-input')).toBe(input)
    expect(input).toHaveFocus()
    expect(screen.getByTestId('node-chat-send-button')).toBeEnabled()
  })

  it('measures the composer after switching from hidden Details to the Chat tab', async () => {
    const { user } = renderWithProviders(dialog())
    const input = screen.getByTestId('node-chat-input')
    let scrollHeight = 0
    Object.defineProperty(input, 'scrollHeight', {
      configurable: true,
      get: () => scrollHeight,
    })

    const panel = screen.getByTestId('node-chat-tab-panel')
    expect(panel.className.split(/\s+/)).toContain('hidden')
    expect(input.style.height).toBe('')

    scrollHeight = 36
    await user.click(screen.getByTestId('node-chat-tab'))

    expect(panel.className.split(/\s+/)).not.toContain('hidden')
    expect(input.style.height).toBe('36px')
    await user.type(input, 'Hello')
    expect(input).toHaveValue('Hello')
  })

  it('resets the draft and composer height when switching nodes or reopening', async () => {
    const { user, rerender } = renderWithProviders(dialog(sampleRoadmap.nodes[1]))
    let input = screen.getByTestId('node-chat-input')
    Object.defineProperty(input, 'scrollHeight', {
      configurable: true,
      get: () => 36,
    })

    await user.type(input, 'Draft for ownership')
    expect(input).toHaveValue('Draft for ownership')
    expect(input.style.height).toBe('36px')

    // Switching nodes remounts the chat with a clean draft and height.
    rerender(dialog(sampleRoadmap.nodes[0]))
    input = screen.getByTestId('node-chat-input')
    expect(input).toHaveValue('')
    expect(input.style.height).toBe('')

    await user.type(input, 'Draft for basics')
    // Closing and reopening the dialog also starts from a clean composer.
    rerender(dialog(null))
    expect(screen.queryByTestId('node-chat-input')).not.toBeInTheDocument()
    rerender(dialog(sampleRoadmap.nodes[0]))
    input = screen.getByTestId('node-chat-input')
    expect(input).toHaveValue('')
    expect(input.style.height).toBe('')
  })

  it('closes from the close button', async () => {
    const { user } = renderWithProviders(dialog())
    const element = screen.getByTestId('node-dialog') as HTMLDialogElement

    await user.click(within(element).getByTestId('node-close-button'))
    expect(element.open).toBe(false)
  })
})
