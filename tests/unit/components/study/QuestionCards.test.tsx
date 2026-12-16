import { describe, expect, it, vi } from 'vitest'
import QuestionCards from '@/components/study/QuestionCards'
import { renderWithProviders, screen } from '@tests/unit/render'
import { sampleRoadmap, sampleSettings, sampleStudyKit } from '@tests/unit/fixtures'
import { expectNoA11yViolations } from '@tests/unit/a11y'

describe('QuestionCards', () => {
  it('grades a free-text answer locally and records the attempt', async () => {
    const cards = sampleStudyKit.questionCards!
    const onUpdate = vi.fn()
    const { user, container } = renderWithProviders(
      <QuestionCards
        set={cards}
        onUpdate={onUpdate}
        settings={sampleSettings}
        roadmap={sampleRoadmap}
        isConfigured
        onOpenSettings={vi.fn()}
      />,
    )
    await expectNoA11yViolations(container, { name: 'study/question-cards' })

    await user.type(screen.getByTestId('question-answer-input'), 'own')
    await user.click(screen.getByTestId('question-check-button'))

    expect(onUpdate).toHaveBeenCalledWith({
      cards: cards.cards,
      attempts: { 'question-ownership': { answer: 'own', correct: true } },
    })
  })

  it('rejects a blank submission and reveals the correct answer', async () => {
    const { user, container } = renderWithProviders(
      <QuestionCards
        set={sampleStudyKit.questionCards!}
        onUpdate={vi.fn()}
        settings={sampleSettings}
        roadmap={sampleRoadmap}
        isConfigured
        onOpenSettings={vi.fn()}
      />,
    )

    await user.click(screen.getByTestId('question-check-button'))
    expect(screen.getByTestId('question-empty-answer-error')).toBeInTheDocument()
    await expectNoA11yViolations(container, { name: 'study/question-validation-error' })

    await user.click(screen.getByTestId('question-reveal-button'))
    expect(screen.getByTestId('question-correct-answer')).toHaveTextContent('own')
    await expectNoA11yViolations(container, { name: 'study/question-answer-revealed' })
  })

  it('moves between questions', async () => {
    const { user } = renderWithProviders(
      <QuestionCards
        set={sampleStudyKit.questionCards!}
        onUpdate={vi.fn()}
        settings={sampleSettings}
        roadmap={sampleRoadmap}
        isConfigured
        onOpenSettings={vi.fn()}
      />,
    )

    expect(screen.getByTestId('question-card')).toHaveAttribute(
      'data-question-id',
      'question-ownership',
    )

    await user.click(screen.getByTestId('question-next-button'))
    expect(screen.getByTestId('question-card')).toHaveAttribute(
      'data-question-id',
      'question-borrowing',
    )
  })
})
