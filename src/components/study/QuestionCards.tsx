/**
 * Question-card practice.
 *
 * Local grading runs first (`validate-answer.ts`): multiple-choice and free-text
 * answers are checked instantly, blank submissions are rejected, the answer can
 * always be revealed, and attempts/scores are stored on the session so they
 * survive reloads. The optional LLM coaching note is a second step and never
 * changes the local correct/incorrect result.
 */
import { useRef, useState } from 'react'
import { useI18n } from '@/i18n/i18n-context'
import type { Roadmap } from '@/types/roadmap'
import type { LlmSettings } from '@/services/settings/llm-settings'
import { generateAnswerFeedback } from '@/services/study/generate'
import type { QuestionCardSet } from '@/types/study'
import { isCorrectAnswer } from '@/utils/study/validate-answer'
import { BaseButton, BaseInput, BaseNotice, BaseTypography } from '@/components/ui'

export interface QuestionCardsProps {
  set: QuestionCardSet
  onUpdate: (next: QuestionCardSet) => void
  settings: LlmSettings
  roadmap: Roadmap
  isConfigured: boolean
  onOpenSettings: () => void
  /** Optional weak-spot subset; when provided the deck shows only these ids. */
  weakIds?: string[]
}

export default function QuestionCards({
  set,
  onUpdate,
  settings,
  roadmap,
  isConfigured,
  onOpenSettings,
  weakIds,
}: QuestionCardsProps) {
  const { t } = useI18n()
  const [index, setIndex] = useState(0)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [revealed, setRevealed] = useState<Set<string>>(new Set())
  const [emptyError, setEmptyError] = useState(false)
  const [feedback, setFeedback] = useState<Record<string, string>>({})
  const [feedbackError, setFeedbackError] = useState<Record<string, string>>({})
  const [feedbackBusy, setFeedbackBusy] = useState<string | null>(null)
  const feedbackBusyRef = useRef(false)

  const cards = weakIds
    ? set.cards.filter((entry) => weakIds.includes(entry.id))
    : set.cards

  if (cards.length === 0) {
    return (
      <BaseTypography
        as="p"
        variant="caption"
        data-testid="question-empty"
        className="px-2 py-4"
      >
        {weakIds ? t('study.review.emptyArtifact') : t('study.question.empty')}
      </BaseTypography>
    )
  }

  const safeIndex = Math.min(index, cards.length - 1)
  const card = cards[safeIndex]
  const attempt = set.attempts[card.id]
  const draft = drafts[card.id] ?? attempt?.answer ?? ''
  const isRevealed = revealed.has(card.id)
  const score = cards.filter((entry) => set.attempts[entry.id]?.correct).length

  const updateDraft = (value: string) => {
    setDrafts((current) => ({ ...current, [card.id]: value }))
    if (emptyError) setEmptyError(false)
  }

  const check = () => {
    if (!draft.trim()) {
      setEmptyError(true)
      return
    }
    const correct = isCorrectAnswer(card, draft)
    onUpdate({
      cards: set.cards,
      attempts: {
        ...set.attempts,
        [card.id]: { answer: draft.trim(), correct },
      },
    })
    setEmptyError(false)
  }

  const toggleReveal = () => {
    setRevealed((current) => {
      const next = new Set(current)
      if (next.has(card.id)) next.delete(card.id)
      else next.add(card.id)
      return next
    })
  }

  const requestFeedback = async () => {
    if (!attempt || feedbackBusyRef.current || !isConfigured) return
    feedbackBusyRef.current = true
    setFeedbackBusy(card.id)
    setFeedbackError((current) => {
      const next = { ...current }
      delete next[card.id]
      return next
    })

    const result = await generateAnswerFeedback({
      settings,
      roadmap,
      question: card,
      answer: attempt.answer,
      correct: attempt.correct,
    })

    feedbackBusyRef.current = false
    setFeedbackBusy(null)
    if (result.ok) {
      setFeedback((current) => ({ ...current, [card.id]: result.feedback }))
    } else {
      setFeedbackError((current) => ({ ...current, [card.id]: result.message }))
    }
  }

  const reset = () => {
    onUpdate({ cards: set.cards, attempts: {} })
    setDrafts({})
    setRevealed(new Set())
    setFeedback({})
    setFeedbackError({})
    setIndex(0)
    setEmptyError(false)
  }

  const go = (delta: number) => {
    setIndex((current) => {
      const next = current + delta
      if (next < 0) return cards.length - 1
      if (next >= cards.length) return 0
      return next
    })
    setEmptyError(false)
  }

  const currentFeedback = feedback[card.id]
  const currentFeedbackError = feedbackError[card.id]

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-muted">
        <span>
          {t('study.question.progress', { current: safeIndex + 1, total: cards.length })}
        </span>
        <span>{t('study.question.score', { correct: score })}</span>
      </div>

      <div data-testid="question-card" data-question-id={card.id} className="rounded-lg border border-border bg-surface p-3">
        <BaseTypography
          as="p"
          variant="plain"
          data-testid="question-prompt"
          className="break-words text-sm font-medium text-fg"
        >
          {card.prompt}
        </BaseTypography>

        {card.kind === 'choice' ? (
          <fieldset className="mt-3 space-y-1.5">
            <legend className="sr-only">{t('study.question.choiceLabel')}</legend>
            {(card.choices ?? []).map((choice, choiceIndex) => (
              <label
                key={choice}
                data-testid="question-choice"
                data-choice-index={choiceIndex}
                className="touch-target flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-sm text-fg-body hover:bg-surface-muted"
              >
                <BaseInput
                  variant="plain"
                  type="radio"
                  name={`question-${card.id}`}
                  value={choice}
                  checked={draft === choice}
                  onChange={() => updateDraft(choice)}
                  className="accent-accent"
                />
                <span className="min-w-0 break-words">{choice}</span>
              </label>
            ))}
          </fieldset>
        ) : (
          <div className="mt-3">
            <BaseInput
              id={`answer-${card.id}`}
              type="text"
              data-testid="question-answer-input"
              label={t('study.question.inputLabel')}
              labelClassName="mb-1 block text-xs font-medium text-fg-muted"
              inputSize="sm"
              value={draft}
              onChange={(event) => updateDraft(event.target.value)}
              error={emptyError ? t('study.question.emptyAnswer') : undefined}
              errorTestId="question-empty-answer-error"
              className="mt-1"
            />
          </div>
        )}

        {card.kind === 'choice' && emptyError && (
          <p
            role="alert"
            data-testid="question-empty-answer-error"
            className="mt-2 text-xs text-status-danger"
          >
            {t('study.question.emptyAnswer')}
          </p>
        )}

        <div className="mt-3 flex flex-wrap gap-1">
          <BaseButton
            type="button"
            variant="primary"
            size="sm"
            data-testid="question-check-button"
            onClick={check}
          >
            {t('study.question.check')}
          </BaseButton>
          <BaseButton
            type="button"
            variant="outline"
            size="sm"
            data-testid="question-reveal-button"
            aria-expanded={isRevealed}
            onClick={toggleReveal}
            className="text-fg"
          >
            {isRevealed ? t('study.question.hideAnswer') : t('study.question.showAnswer')}
          </BaseButton>
          <BaseButton
            type="button"
            variant="outline"
            size="sm"
            data-testid="question-reset-button"
            onClick={reset}
            className="text-fg"
          >
            {t('study.question.reset')}
          </BaseButton>
        </div>

        {attempt && (
          <BaseNotice
            variant={attempt.correct ? 'success' : 'error'}
            size="sm"
            role="status"
            data-testid="question-attempt-status"
            className="mt-3"
          >
            <p className="font-semibold">
              {attempt.correct
                ? t('study.question.correct')
                : t('study.question.incorrect')}
            </p>
            {!attempt.correct && (
              <p className="mt-0.5 break-words">
                {t('study.question.correctAnswer', { answer: card.answer })}
              </p>
            )}
            {card.explanation && (
              <p className="mt-0.5 break-words text-fg-body">
                {t('study.question.explanation', { explanation: card.explanation })}
              </p>
            )}
          </BaseNotice>
        )}

        {isRevealed && (
          <div className="mt-3 rounded-md border border-border bg-surface-raised px-2.5 py-2 text-xs text-fg-body">
            <p data-testid="question-correct-answer" className="break-words">
              {t('study.question.correctAnswer', { answer: card.answer })}
            </p>
            {card.explanation && (
              <p className="mt-0.5 break-words">
                {t('study.question.explanation', { explanation: card.explanation })}
              </p>
            )}
          </div>
        )}

        {card.kind === 'input' && (
          <div className="mt-3 border-t border-border pt-2">
            <BaseButton
              type="button"
              variant="outline"
              size="sm"
              data-testid="question-feedback-button"
              onClick={() => void requestFeedback()}
              disabled={!attempt || feedbackBusy === card.id || !isConfigured}
              className="text-fg"
            >
              {feedbackBusy === card.id
                ? t('study.question.feedbackLoading')
                : t('study.question.getFeedback')}
            </BaseButton>
            {!isConfigured && (
              <BaseButton
                type="button"
                variant="unstyled"
                size="none"
                data-testid="question-settings-button"
                onClick={onOpenSettings}
                className="touch-target ml-1 inline-flex items-center text-xs font-medium text-accent underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {t('study.openSettings')}
              </BaseButton>
            )}
            {!attempt && (
              <p data-testid="question-feedback-hint" className="mt-1 text-[11px] text-fg-muted">
                {t('study.question.feedbackNeedsAnswer')}
              </p>
            )}
            {currentFeedback && (
              <div data-testid="question-feedback" className="mt-2 rounded-md bg-surface-muted px-2.5 py-2 text-xs text-fg-body">
                <p className="font-semibold text-fg">{t('study.question.feedbackTitle')}</p>
                <p className="mt-0.5 break-words">{currentFeedback}</p>
              </div>
            )}
            {currentFeedbackError && (
              <p role="alert" data-testid="question-feedback-error" className="mt-1 text-xs text-status-danger">
                {t('study.question.feedbackFailed')}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap justify-between gap-2">
        <BaseButton
          type="button"
          variant="outline"
          size="sm"
          data-testid="question-prev-button"
          onClick={() => go(-1)}
          className="text-fg"
        >
          {t('study.question.previous')}
        </BaseButton>
        <BaseButton
          type="button"
          variant="outline"
          size="sm"
          data-testid="question-next-button"
          onClick={() => go(1)}
          className="text-fg"
        >
          {t('study.question.next')}
        </BaseButton>
      </div>
    </div>
  )
}
