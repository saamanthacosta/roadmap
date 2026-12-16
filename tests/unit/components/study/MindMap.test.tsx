import { describe, expect, it } from 'vitest'
import MindMap from '@/components/study/MindMap'
import { renderWithProviders, screen } from '@tests/unit/render'
import { sampleStudyKit } from '@tests/unit/fixtures'
import { expectNoA11yViolations } from '@tests/unit/a11y'

describe('MindMap', () => {
  it('traverses the visible tree with the keyboard and collapses a branch', async () => {
    const { user, container } = renderWithProviders(<MindMap mindMap={sampleStudyKit.mindMap!} />)

    expect(screen.getByRole('tree')).toBeInTheDocument()
    const nodes = screen.getAllByTestId('mind-map-node')
    expect(nodes).toHaveLength(4)
    await expectNoA11yViolations(container, { name: 'study/mind-map' })

    nodes[0].focus()
    await user.keyboard('{ArrowDown}')
    expect(nodes[1]).toHaveFocus()

    await user.keyboard('{ArrowLeft}')
    expect(nodes[1].closest('[role="treeitem"]')).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    expect(screen.getAllByTestId('mind-map-node')).toHaveLength(3)

    await user.keyboard('{ArrowLeft}')
    expect(nodes[0]).toHaveFocus()

    await user.click(nodes[0])
    expect(screen.getAllByTestId('mind-map-node')).toHaveLength(1)
    expect(screen.getByRole('treeitem')).toHaveAttribute('aria-expanded', 'false')
  })

  it('moves focus to the first and last visible node with Home and End', async () => {
    const { user } = renderWithProviders(<MindMap mindMap={sampleStudyKit.mindMap!} />)
    const nodes = screen.getAllByTestId('mind-map-node')

    nodes[1].focus()
    await user.keyboard('{End}')
    expect(nodes[nodes.length - 1]).toHaveFocus()

    await user.keyboard('{Home}')
    expect(nodes[0]).toHaveFocus()
  })
})
