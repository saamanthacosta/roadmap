/**
 * Local grading for question cards.
 *
 * Grading happens in the browser before any optional LLM feedback, so an answer
 * is judged instantly and offline. Comparison folds case, surrounding and
 * repeated whitespace, and accents (NFD + combining-mark removal), then accepts
 * the canonical answer plus any alternate accepted answers.
 */
import type { QuestionCard } from '@/types/study'

/**
 * Fold an answer into its comparison form.
 *
 * `Francês` → `frances`, `  Rust   basics ` → `rust basics`, `SIZED` → `sized`.
 */
export function normalizeAnswer(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Every answer string accepted for a card, canonical answer first. */
export function acceptedAnswersFor(card: QuestionCard): string[] {
  return [card.answer, ...(card.acceptedAnswers ?? [])]
}

/**
 * Grade a submitted answer.
 *
 * A blank submission is never correct, so callers can use this as the empty
 * guard as well as the grader.
 */
export function isCorrectAnswer(card: QuestionCard, submitted: string): boolean {
  const normalized = normalizeAnswer(submitted)
  if (!normalized) return false
  return acceptedAnswersFor(card).some(
    (candidate) => normalizeAnswer(candidate) === normalized,
  )
}
