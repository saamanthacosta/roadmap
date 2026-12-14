import { describe, expect, it, vi } from 'vitest'
import RoadmapNodeDialog from './RoadmapNodeDialog'
import { renderWithProviders, screen, within } from '../test/render'
import { sampleRoadmap, sampleSettings } from '../test/fixtures'
import { expectNoA11yViolations } from '../test/a11y'

function dialog(node = sampleRoadmap.nodes[1]) {
  return (
    <RoadmapNodeDialog
      roadmap={sampleRoadmap}
      node={node}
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

  it('closes from the close button', async () => {
    const { user } = renderWithProviders(dialog())
    const element = screen.getByTestId('node-dialog') as HTMLDialogElement

    await user.click(within(element).getByTestId('node-close-button'))
    expect(element.open).toBe(false)
  })
})
