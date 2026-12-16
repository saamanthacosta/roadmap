import { describe, expect, it, vi } from 'vitest'
import StudyToolsPanel from '@/components/study/StudyToolsPanel'
import { renderWithProviders, screen, within } from '@tests/unit/render'
import {
  sampleChatSession,
  sampleRoadmap,
  sampleSettings,
  sampleStudyKitWithProgress,
} from '@tests/unit/fixtures'
import { expectNoA11yViolations } from '@tests/unit/a11y'

function tool(id: string): HTMLElement {
  const match = screen
    .getAllByTestId('study-tool-button')
    .find((button) => button.dataset.tool === id)
  if (!match) throw new Error(`Missing study tool ${id}`)
  return match
}

describe('StudyToolsPanel', () => {
  it('lists every tool and switches to a stored artifact', async () => {
    const { user, container } = renderWithProviders(
      <StudyToolsPanel
        session={sampleChatSession}
        settings={sampleSettings}
        isConfigured
        roadmap={sampleRoadmap}
        onUpdateStudyKit={vi.fn()}
        onOpenSettings={vi.fn()}
        storageAvailable
        open={false}
        onClose={vi.fn()}
      />,
    )

    const rail = screen.getByTestId('study-rail')
    expect(within(rail).getAllByTestId('study-tool-button')).toHaveLength(6)
    await expectNoA11yViolations(container, { name: 'study/rail' })

    await user.click(tool('question-cards'))
    const panel = screen.getByTestId('study-artifact-panel')
    expect(panel).toHaveAttribute('data-tool', 'question-cards')
    expect(within(panel).getByTestId('question-prompt')).toBeInTheDocument()
    await expectNoA11yViolations(container, { name: 'study/question-cards-artifact' })
  })

  it('asks for confirmation before regenerating an artifact', async () => {
    const { user } = renderWithProviders(
      <StudyToolsPanel
        session={sampleChatSession}
        settings={sampleSettings}
        isConfigured
        roadmap={sampleRoadmap}
        onUpdateStudyKit={vi.fn()}
        onOpenSettings={vi.fn()}
        storageAvailable
        open={false}
        onClose={vi.fn()}
      />,
    )

    await user.click(tool('question-cards'))
    await user.click(screen.getByTestId('study-regenerate-button'))

    expect(screen.getByTestId('study-regenerate-confirm-dialog')).toBeInTheDocument()
    await user.click(screen.getByTestId('study-regenerate-cancel-button'))
    expect(screen.queryByTestId('study-regenerate-confirm-dialog')).not.toBeInTheDocument()
  })

  it('opens the weak-spot review from the progress card', async () => {
    const { user, container } = renderWithProviders(
      <StudyToolsPanel
        session={{ ...sampleChatSession, studyKit: sampleStudyKitWithProgress }}
        settings={sampleSettings}
        isConfigured
        roadmap={sampleRoadmap}
        onUpdateStudyKit={vi.fn()}
        onOpenSettings={vi.fn()}
        storageAvailable
        open={false}
        onClose={vi.fn()}
      />,
    )

    await user.click(screen.getByTestId('study-progress-review-button'))
    expect(screen.getByTestId('study-review')).toBeInTheDocument()
    expect(screen.getAllByTestId('study-review-item')).toHaveLength(3)
    await expectNoA11yViolations(container, { name: 'study/review-queue' })
  })

  it('warns and disables generation when there is no roadmap', async () => {
    const { container } = renderWithProviders(
      <StudyToolsPanel
        session={sampleChatSession}
        settings={sampleSettings}
        isConfigured
        onUpdateStudyKit={vi.fn()}
        onOpenSettings={vi.fn()}
        storageAvailable
        open={false}
        onClose={vi.fn()}
      />,
    )

    expect(screen.getByTestId('study-empty-roadmap')).toBeInTheDocument()
    expect(tool('question-cards')).toBeDisabled()
    await expectNoA11yViolations(container, { name: 'study/no-roadmap' })
  })
})
