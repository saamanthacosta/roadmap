/**
 * Interview question bank.
 *
 * Each question reveals its model answer and tips on demand, and the learner can
 * self-mark it as confident or for review. Self-marks are stored in the
 * session's `InterviewQuestionSet.marks`, so they survive reloads.
 */
import { useState } from 'react'
import { useI18n } from '../lib/i18n/i18n-context'
import type { InterviewMark, InterviewQuestionSet } from '../lib/study/types'

export interface InterviewQuestionsProps {
  set: InterviewQuestionSet
  onUpdate: (next: InterviewQuestionSet) => void
  /** Optional weak-spot subset; when provided the bank shows only these ids. */
  weakIds?: string[]
}

export default function InterviewQuestions({
  set,
  onUpdate,
  weakIds,
}: InterviewQuestionsProps) {
  const { t } = useI18n()
  const [revealed, setRevealed] = useState<Set<string>>(new Set())

  const questions = weakIds
    ? set.questions.filter((entry) => weakIds.includes(entry.id))
    : set.questions

  if (questions.length === 0) {
    return (
      <p data-testid="interview-empty" className="px-2 py-4 text-xs text-fg-muted">
        {weakIds ? t('study.review.emptyArtifact') : t('study.interview.empty')}
      </p>
    )
  }

  const toggleReveal = (id: string) => {
    setRevealed((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const mark = (id: string, next: InterviewMark) => {
    onUpdate({
      questions: set.questions,
      marks: { ...set.marks, [id]: next },
    })
  }

  return (
    <div className="space-y-3">
      {questions.map((question, index) => {
        const open = revealed.has(question.id)
        const markValue = set.marks[question.id]

        return (
          <article
            key={question.id}
            data-testid="interview-question-item"
            data-question-id={question.id}
            className="rounded-lg border border-border bg-surface p-3"
          >
            <p className="text-xs text-fg-muted">
              {t('study.interview.progress', {
                current: index + 1,
                total: questions.length,
              })}
            </p>
            <p className="mt-1 break-words text-sm font-medium text-fg">
              {question.question}
            </p>

            <div className="mt-2 flex flex-wrap items-center gap-1">
              <button
                type="button"
                data-testid="interview-reveal-button"
                aria-expanded={open}
                onClick={() => toggleReveal(question.id)}
                className="rounded-md border border-border px-2 py-1 text-xs font-medium text-fg transition-colors hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {open
                  ? t('study.interview.hideAnswer')
                  : t('study.interview.showAnswer')}
              </button>
              <button
                type="button"
                data-testid="interview-confident-button"
                aria-pressed={markValue === 'confident'}
                onClick={() => mark(question.id, 'confident')}
                className={`rounded-md px-2 py-1 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-status-success ${
                  markValue === 'confident'
                    ? 'bg-status-success/15 text-status-success'
                    : 'border border-border text-fg hover:bg-surface-muted'
                }`}
              >
                {t('study.interview.confident')}
              </button>
              <button
                type="button"
                data-testid="interview-review-button"
                aria-pressed={markValue === 'review'}
                onClick={() => mark(question.id, 'review')}
                className={`rounded-md px-2 py-1 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-status-warning ${
                  markValue === 'review'
                    ? 'bg-status-warning/15 text-status-warning'
                    : 'border border-border text-fg hover:bg-surface-muted'
                }`}
              >
                {t('study.interview.review')}
              </button>
            </div>

            {open && (
              <div data-testid="interview-answer" className="mt-2 space-y-2 border-t border-border pt-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-fg-muted">
                    {t('study.interview.modelAnswer')}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm text-fg-body">
                    {question.answer}
                  </p>
                </div>
                {question.tips.length > 0 && (
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-fg-muted">
                      {t('study.interview.tips')}
                    </p>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-sm text-fg-body">
                      {question.tips.map((tip, tipIndex) => (
                        <li key={tipIndex} className="break-words">
                          {tip}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </article>
        )
      })}
    </div>
  )
}
