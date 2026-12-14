/**
 * Flip-card study deck.
 *
 * The deck order and flip state are local; the known/review marks live on the
 * session's `StudyCardSet`, so they survive a reload. A one-card deck renders
 * with navigation disabled, and an empty deck renders an empty state instead of
 * an index error.
 */
import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '../lib/i18n/i18n-context'
import type { StudyCardMark, StudyCardSet } from '../lib/study/types'

export interface StudyCardsProps {
  set: StudyCardSet
  onUpdate: (next: StudyCardSet) => void
  /** Optional weak-spot subset; when provided the deck shows only these ids. */
  weakIds?: string[]
}

function shuffled(ids: string[]): string[] {
  const next = [...ids]
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1))
    ;[next[index], next[swap]] = [next[swap], next[index]]
  }
  return next
}

export default function StudyCards({ set, onUpdate, weakIds }: StudyCardsProps) {
  const { t } = useI18n()
  const weakSet = weakIds ? new Set(weakIds) : null
  const visibleCards = weakSet
    ? set.cards.filter((card) => weakSet.has(card.id))
    : set.cards
  // Marks are written back as a new normalized card array, so key the deck on
  // the ids themselves: marking a card must not reset its position or flip.
  const deckSignature = visibleCards.map((card) => card.id).join('\u0000')
  const cardIds = useMemo(() => visibleCards.map((card) => card.id), [deckSignature])
  const [order, setOrder] = useState<string[]>(cardIds)
  const [index, setIndex] = useState(0)
  const [flipped, setFlipped] = useState(false)

  // A regenerated deck starts from the top with a clean flip state.
  useEffect(() => {
    setOrder(cardIds)
    setIndex(0)
    setFlipped(false)
  }, [cardIds])

  if (visibleCards.length === 0) {
    return (
      <p data-testid="study-card-empty" className="px-2 py-4 text-xs text-fg-muted">
        {weakIds ? t('study.review.emptyArtifact') : t('study.cards.empty')}
      </p>
    )
  }

  const orderedIds = weakSet ? order.filter((id) => weakSet.has(id)) : order
  const safeOrder = orderedIds.length > 0 ? orderedIds : cardIds
  const currentId = safeOrder[Math.min(index, safeOrder.length - 1)]
  const card = visibleCards.find((entry) => entry.id === currentId) ?? visibleCards[0]
  const mark = set.marks[card.id]
  const single = visibleCards.length <= 1

  const go = (delta: number) => {
    const count = safeOrder.length
    setIndex((current) => (current + delta + count) % count)
    setFlipped(false)
  }

  const shuffle = () => {
    setOrder(shuffled(cardIds))
    setIndex(0)
    setFlipped(false)
  }

  const markCard = (next: StudyCardMark) => {
    onUpdate({
      cards: set.cards,
      marks: { ...set.marks, [card.id]: next },
    })
  }

  return (
    <div data-testid="study-card" className="space-y-3">
      <div className="flex items-center justify-between gap-2 text-xs text-fg-muted">
        <span>
          {t('study.cards.progress', {
            current: Math.min(index, safeOrder.length - 1) + 1,
            total: safeOrder.length,
          })}
        </span>
        <button
          type="button"
          data-testid="study-card-shuffle-button"
          onClick={shuffle}
          disabled={single}
          className="rounded-md border border-border px-2 py-1 font-medium text-fg transition-colors hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
        >
          {t('study.cards.shuffle')}
        </button>
      </div>

      <button
        type="button"
        data-testid="study-card-flip-button"
        data-card-id={card.id}
        onClick={() => setFlipped((current) => !current)}
        className="flex min-h-[9rem] w-full flex-col items-start gap-2 rounded-xl border border-border bg-surface p-4 text-left shadow-sm transition-colors hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span className="text-[11px] font-semibold uppercase tracking-wide text-fg-muted">
          {flipped ? t('study.cards.back') : t('study.cards.front')}
        </span>
        <span className="min-w-0 break-words text-sm text-fg">
          {flipped ? card.back : card.front}
        </span>
        <span className="sr-only">{t('study.cards.flip')}</span>
      </button>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1">
          <button
            type="button"
            data-testid="study-card-prev-button"
            onClick={() => go(-1)}
            disabled={single}
            className="rounded-md border border-border px-2 py-1 text-xs font-medium text-fg transition-colors hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t('study.cards.previous')}
          </button>
          <button
            type="button"
            data-testid="study-card-next-button"
            onClick={() => go(1)}
            disabled={single}
            className="rounded-md border border-border px-2 py-1 text-xs font-medium text-fg transition-colors hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t('study.cards.next')}
          </button>
        </div>

        <div className="flex gap-1" role="group" aria-label={t('study.cards.progress', {
          current: Math.min(index, safeOrder.length - 1) + 1,
          total: safeOrder.length,
        })}>
          <button
            type="button"
            data-testid="study-card-known-button"
            aria-pressed={mark === 'known'}
            onClick={() => markCard('known')}
            className={`rounded-md px-2 py-1 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-status-success ${
              mark === 'known'
                ? 'bg-status-success/15 text-status-success'
                : 'border border-border text-fg hover:bg-surface-muted'
            }`}
          >
            {t('study.cards.known')}
          </button>
          <button
            type="button"
            data-testid="study-card-review-button"
            aria-pressed={mark === 'review'}
            onClick={() => markCard('review')}
            className={`rounded-md px-2 py-1 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-status-warning ${
              mark === 'review'
                ? 'bg-status-warning/15 text-status-warning'
                : 'border border-border text-fg hover:bg-surface-muted'
            }`}
          >
            {t('study.cards.review')}
          </button>
        </div>
      </div>
    </div>
  )
}
