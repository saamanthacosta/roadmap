import { describe, expect, it, vi } from 'vitest'
import RoadmapGraph from '@/components/roadmap/RoadmapGraph'
import { fireEvent, renderWithProviders, screen, waitFor, within } from '@tests/unit/render'
import { sampleRoadmap, sampleSettings } from '@tests/unit/fixtures'
import { expectNoA11yViolations } from '@tests/unit/a11y'

function graph() {
  return (
    <RoadmapGraph
      roadmap={sampleRoadmap}
      sourcePrompt="Learn Rust"
      settings={sampleSettings}
      isConfigured
      onOpenSettings={vi.fn()}
    />
  )
}

describe('RoadmapGraph', () => {
  it('renders every node and opens the node dialog from a card', async () => {
    const { user, container } = renderWithProviders(graph())

    expect(screen.getByTestId('roadmap-graph')).toBeInTheDocument()
    const nodes = screen.getAllByTestId('roadmap-node')
    expect(nodes).toHaveLength(sampleRoadmap.nodes.length)
    expect(screen.getByTestId('roadmap-export-jpeg-button')).toBeInTheDocument()
    expect(screen.getByTestId('roadmap-export-pdf-button')).toBeInTheDocument()
    await expectNoA11yViolations(container, { name: 'roadmap/graph' })

    await user.click(nodes.find((node) => node.dataset.nodeId === 'ownership')!)

    const dialog = screen.getByTestId('node-dialog')
    expect(dialog).toHaveAttribute('open')
    expect(within(dialog).getByRole('heading', { name: 'Ownership and borrowing' })).toBeInTheDocument()
    await expectNoA11yViolations(container, { name: 'roadmap/node-dialog-details' })

    await user.click(within(dialog).getByTestId('node-close-button'))
    expect((dialog as HTMLDialogElement).open).toBe(false)
  })

  it('reveals the edge tooltip on keyboard focus', async () => {
    const { container } = renderWithProviders(graph())

    const hit = screen.getAllByTestId('roadmap-edge-hit')[0]
    fireEvent.focusIn(hit)

    await waitFor(() => {
      expect(screen.getByTestId('roadmap-edge-tooltip')).toBeInTheDocument()
    })
    expect(screen.getByTestId('roadmap-edge-tooltip')).toHaveTextContent('Rust basics')
    await expectNoA11yViolations(container, { name: 'roadmap/edge-tooltip' })
  })
})
