import { describe, expect, it, vi } from 'vitest'
import StudyProgressCard from '@/components/study/StudyProgressCard'
import { renderWithProviders, screen, within } from '@tests/unit/render'
import { sampleStudyKit, sampleStudyKitWithProgress } from '@tests/unit/fixtures'
import { expectNoA11yViolations } from '@tests/unit/a11y'

describe('StudyProgressCard', () => {
  it('summarises each artifact and opens the weak-spot review', async () => {
    const onReview = vi.fn()
    const { user, container } = renderWithProviders(
      <StudyProgressCard
        kit={sampleStudyKitWithProgress}
        hasRoadmap
        onReview={onReview}
      />,
    )

    expect(screen.getAllByTestId('study-progress-row')).toHaveLength(3)
    await expectNoA11yViolations(container, { name: 'study/progress' })
    const questionRow = screen
      .getAllByTestId('study-progress-row')
      .find((row) => row.dataset.artifact === 'question-cards')!
    expect(within(questionRow).getByRole('progressbar')).toHaveAttribute(
      'aria-valuenow',
      '1',
    )

    await user.click(screen.getByTestId('study-progress-review-button'))
    expect(onReview).toHaveBeenCalledTimes(1)
  })

  it('shows nothing due once every weak spot is cleared', () => {
    renderWithProviders(
      <StudyProgressCard kit={sampleStudyKit} hasRoadmap onReview={vi.fn()} />,
    )

    expect(screen.getByTestId('study-progress-nothing-due')).toBeInTheDocument()
    expect(screen.queryByTestId('study-progress-review-button')).not.toBeInTheDocument()
  })

  it('hides without a roadmap or without any generated artifact', () => {
    const { rerender } = renderWithProviders(
      <StudyProgressCard kit={sampleStudyKit} hasRoadmap={false} onReview={vi.fn()} />,
    )
    expect(screen.queryByTestId('study-progress')).not.toBeInTheDocument()

    rerender(<StudyProgressCard kit={{}} hasRoadmap onReview={vi.fn()} />)
    expect(screen.queryByTestId('study-progress')).not.toBeInTheDocument()
  })
})
