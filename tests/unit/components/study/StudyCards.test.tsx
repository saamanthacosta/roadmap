import { describe, expect, it, vi } from 'vitest'
import StudyCards from '@/components/study/StudyCards'
import { renderWithProviders, screen } from '@tests/unit/render'
import { sampleStudyKit } from '@tests/unit/fixtures'
import { expectNoA11yViolations } from '@tests/unit/a11y'

describe('StudyCards', () => {
  it('flips a card and records a known mark', async () => {
    const set = sampleStudyKit.studyCards!
    const onUpdate = vi.fn()
    const { user, container } = renderWithProviders(<StudyCards set={set} onUpdate={onUpdate} />)

    const flip = screen.getByTestId('study-card-flip-button')
    expect(flip).toHaveTextContent('What is ownership?')
    await expectNoA11yViolations(container, { name: 'study/study-cards-front' })

    await user.click(flip)
    expect(screen.getByTestId('study-card-flip-button')).toHaveTextContent('One owner per value.')
    await expectNoA11yViolations(container, { name: 'study/study-cards-back' })

    await user.click(screen.getByTestId('study-card-known-button'))
    expect(onUpdate).toHaveBeenCalledWith({
      cards: set.cards,
      marks: { 'card-ownership': 'known' },
    })
  })

  it('navigates between cards and disables controls for a single-card deck', async () => {
    const set = sampleStudyKit.studyCards!
    const { user } = renderWithProviders(<StudyCards set={set} onUpdate={vi.fn()} />)

    expect(screen.getByTestId('study-card-flip-button')).toHaveAttribute(
      'data-card-id',
      'card-ownership',
    )

    await user.click(screen.getByTestId('study-card-next-button'))
    expect(screen.getByTestId('study-card-flip-button')).toHaveAttribute(
      'data-card-id',
      'card-borrowing',
    )

    await user.click(screen.getByTestId('study-card-shuffle-button'))
    expect(screen.getByTestId('study-card')).toBeInTheDocument()

    const single = { cards: [set.cards[0]], marks: {} }
    renderWithProviders(<StudyCards set={single} onUpdate={vi.fn()} />)
    expect(screen.getAllByTestId('study-card-shuffle-button')[1]).toBeDisabled()
  })
})
