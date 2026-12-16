/**
 * Compact study-dashboard card above the rail's tool list.
 *
 * It derives everything from the persisted `StudyKit`, so answering a question
 * or marking a card updates the rows on the next render without extra state.
 * Only artifacts that exist get a row — a missing generator is never shown as
 * zero progress — and the review trigger disappears into a "nothing due" note
 * once every weak spot is cleared.
 */
import { useI18n } from '@/i18n/i18n-context'
import { studyProgress, weakSpotCount, weakSpots } from '@/utils/study/progress'
import type { StudyArtifactId, StudyKit } from '@/types/study'
import { BaseButton, BaseTypography } from '@/components/ui'

export interface StudyProgressCardProps {
  kit: StudyKit
  /** Without a roadmap the whole card is hidden, per the empty-state rules. */
  hasRoadmap: boolean
  onReview: () => void
}

interface ProgressRowProps {
  label: string
  valueText: string
  value: number
  max: number
  barLabel: string
  artifact: StudyArtifactId
}

function ProgressRow({ label, valueText, value, max, barLabel, artifact }: ProgressRowProps) {
  const ratio = max > 0 ? Math.round((value / max) * 100) : 0
  return (
    <div data-testid="study-progress-row" data-artifact={artifact}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <BaseTypography
          as="span"
          variant="plain"
          className="min-w-0 truncate font-medium text-fg"
        >
          {label}
        </BaseTypography>
        <span className="shrink-0 text-fg-muted">{valueText}</span>
      </div>
      <div
        role="progressbar"
        aria-label={barLabel}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={valueText}
        className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted"
      >
        <div
          className="h-full rounded-full bg-accent"
          style={{ width: `${ratio}%` }}
        />
      </div>
    </div>
  )
}

export default function StudyProgressCard({
  kit,
  hasRoadmap,
  onReview,
}: StudyProgressCardProps) {
  const { t } = useI18n()
  if (!hasRoadmap) return null

  const progress = studyProgress(kit)
  const spots = weakSpots(kit)
  const weakCount = weakSpotCount(spots)

  const hasQuestionCards = progress.questionCards.total > 0
  const hasStudyCards = progress.studyCards.total > 0
  const hasInterviewQuestions = progress.interviewQuestions.total > 0

  // No artifact yet: hide the card instead of showing a broken-looking dashboard.
  if (!hasQuestionCards && !hasStudyCards && !hasInterviewQuestions) return null

  return (
    <section
      aria-label={t('study.progress.title')}
      data-testid="study-progress"
      className="space-y-2 rounded-lg border border-border bg-surface p-3"
    >
      <BaseTypography as="h3" variant="overline">
        {t('study.progress.title')}
      </BaseTypography>

      <div className="space-y-2">
        {hasQuestionCards && (
          <ProgressRow
            artifact="question-cards"
            label={t('study.tool.questionCards')}
            valueText={t('study.progress.questions', {
              attempted: progress.questionCards.attempted,
              total: progress.questionCards.total,
            })}
            value={progress.questionCards.attempted}
            max={progress.questionCards.total}
            barLabel={t('study.progress.questionsLabel')}
          />
        )}
        {hasStudyCards && (
          <ProgressRow
            artifact="study-cards"
            label={t('study.tool.studyCards')}
            valueText={t('study.progress.studyCards', {
              known: progress.studyCards.known,
              review: progress.studyCards.review,
            })}
            value={progress.studyCards.known}
            max={progress.studyCards.total}
            barLabel={t('study.progress.studyCardsLabel')}
          />
        )}
        {hasInterviewQuestions && (
          <ProgressRow
            artifact="interview-questions"
            label={t('study.tool.interviewQuestions')}
            valueText={t('study.progress.interviews', {
              confident: progress.interviewQuestions.confident,
              review: progress.interviewQuestions.review,
            })}
            value={progress.interviewQuestions.confident}
            max={progress.interviewQuestions.total}
            barLabel={t('study.progress.interviewsLabel')}
          />
        )}
      </div>

      {weakCount > 0 ? (
        <BaseButton
          type="button"
          variant="primary"
          size="none"
          data-testid="study-progress-review-button"
          onClick={onReview}
          className="touch-target inline-flex w-full items-center justify-center rounded-md px-2.5 py-1.5 text-xs"
        >
          {t('study.review.action', { count: weakCount })}
        </BaseButton>
      ) : (
        <BaseTypography
          as="p"
          variant="caption"
          role="status"
          data-testid="study-progress-nothing-due"
        >
          {t('study.review.nothingDue')}
        </BaseTypography>
      )}
    </section>
  )
}
