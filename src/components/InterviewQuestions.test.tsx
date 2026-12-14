import { describe, expect, it, vi } from 'vitest'
import InterviewQuestions from './InterviewQuestions'
import { renderWithProviders, screen } from '../test/render'
import { sampleStudyKit } from '../test/fixtures'

describe('InterviewQuestions', () => {
  it('reveals a model answer and records a self-mark', async () => {
    const set = sampleStudyKit.interviewQuestions!
    const onUpdate = vi.fn()
    const { user } = renderWithProviders(
      <InterviewQuestions set={set} onUpdate={onUpdate} />,
    )

    expect(screen.queryByTestId('interview-answer')).not.toBeInTheDocument()

    await user.click(screen.getByTestId('interview-reveal-button'))
    expect(screen.getByTestId('interview-answer')).toHaveTextContent(
      /aliasing XOR mutability/i,
    )
    expect(screen.getByTestId('interview-answer')).toHaveTextContent('Mention lifetimes')

    await user.click(screen.getByTestId('interview-confident-button'))
    expect(onUpdate).toHaveBeenCalledWith({
      questions: set.questions,
      marks: { 'interview-1': 'confident' },
    })
  })

  it('shows the reviewed subset only when weak ids are provided', () => {
    const set = sampleStudyKit.interviewQuestions!
    renderWithProviders(
      <InterviewQuestions set={set} onUpdate={vi.fn()} weakIds={['missing-id']} />,
    )

    expect(screen.getByTestId('interview-empty')).toBeInTheDocument()
  })
})
