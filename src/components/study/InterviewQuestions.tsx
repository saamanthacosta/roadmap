/**
 * Interview question bank.
 *
 * Each question reveals its model answer and tips on demand, and the learner can
 * self-mark it as confident or for review. Self-marks are stored in the
 * session's `InterviewQuestionSet.marks`, so they survive reloads.
 */
import { useState } from 'react'
import { useI18n } from '@/i18n/i18n-context'
import type { InterviewMark, InterviewQuestionSet } from '@/types/study'
import { BaseButton, BaseTypography } from '@/components/ui'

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
      <BaseTypography
        as="p"
        variant="caption"
        data-testid="interview-empty"
        className="px-2 py-4"
      >
        {weakIds ? t('study.review.emptyArtifact') : t('study.interview.empty')}
      </BaseTypography>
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
              <BaseButton
                type="button"
                variant="outline"
                size="xs"
                data-testid="interview-reveal-button"
                aria-expanded={open}
                onClick={() => toggleReveal(question.id)}
                className="text-fg"
              >
                {open
                  ? t('study.interview.hideAnswer')
                  : t('study.interview.showAnswer')}
              </BaseButton>
              <BaseButton
                type="button"
                variant={markValue === 'confident' ? 'success-soft' : 'outline'}
                size="xs"
                data-testid="interview-confident-button"
                aria-pressed={markValue === 'confident'}
                onClick={() => mark(question.id, 'confident')}
                className={markValue === 'confident' ? '' : 'text-fg'}
              >
                {t('study.interview.confident')}
              </BaseButton>
              <BaseButton
                type="button"
                variant={markValue === 'review' ? 'warning-soft' : 'outline'}
                size="xs"
                data-testid="interview-review-button"
                aria-pressed={markValue === 'review'}
                onClick={() => mark(question.id, 'review')}
                className={markValue === 'review' ? '' : 'text-fg'}
              >
                {t('study.interview.review')}
              </BaseButton>
            </div>

            {open && (
              <div data-testid="interview-answer" className="mt-2 space-y-2 border-t border-border pt-2">
                <div>
                  <BaseTypography as="p" variant="fine">
                    {t('study.interview.modelAnswer')}
                  </BaseTypography>
                  <BaseTypography as="p" variant="body" className="mt-1 whitespace-pre-wrap break-words">
                    {question.answer}
                  </BaseTypography>
                </div>
                {question.tips.length > 0 && (
                  <div>
                    <BaseTypography as="p" variant="fine">
                      {t('study.interview.tips')}
                    </BaseTypography>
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
