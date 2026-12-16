import { describe, expect, it, vi } from 'vitest'
import InterviewQuestions from '@/components/study/InterviewQuestions'
import { renderWithProviders, screen } from '@tests/unit/render'
import { sampleStudyKit } from '@tests/unit/fixtures'
import { expectNoA11yViolations } from '@tests/unit/a11y'

describe('InterviewQuestions', () => {
  it('reveals a model answer and records a self-mark', async () => {
    const set = sampleStudyKit.interviewQuestions!
    const onUpdate = vi.fn()
    const { user, container } = renderWithProviders(
      <InterviewQuestions set={set} onUpdate={onUpdate} />,
    )

    expect(screen.queryByTestId('interview-answer')).not.toBeInTheDocument()
    await expectNoA11yViolations(container, { name: 'study/interview-questions' })

    await user.click(screen.getByTestId('interview-reveal-button'))
    expect(screen.getByTestId('interview-answer')).toHaveTextContent(
      /aliasing XOR mutability/i,
    )
    expect(screen.getByTestId('interview-answer')).toHaveTextContent('Mention lifetimes')
    await expectNoA11yViolations(container, { name: 'study/interview-answer' })

    await user.click(screen.getByTestId('interview-confident-button'))
    expect(onUpdate).toHaveBeenCalledWith({
      questions: set.questions,
      marks: { 'interview-1': 'confident' },
    })
  })

  it('shows the reviewed subset only when weak ids are provided', async () => {
    const set = sampleStudyKit.interviewQuestions!
    const { container } = renderWithProviders(
      <InterviewQuestions set={set} onUpdate={vi.fn()} weakIds={['missing-id']} />,
    )

    expect(screen.getByTestId('interview-empty')).toBeInTheDocument()
    await expectNoA11yViolations(container, { name: 'study/interview-empty' })
  })
})
