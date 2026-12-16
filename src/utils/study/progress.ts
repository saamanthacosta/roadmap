/**
 * Aggregate study progress and weak-spot selection.
 *
 * Both helpers are pure and derive everything from a persisted `StudyKit`: no
 * extra state, no timestamps. `studyProgress()` answers "how am I doing?" and
 * `weakSpots()` answers "what should I revisit?" — a missed question attempt or
 * an item the learner explicitly marked for review.
 */
import type { StudyKit } from '@/types/study'

/** Progress for the question-card artifact. */
export interface QuestionCardProgress {
  total: number
  attempted: number
  correct: number
  incorrect: number
}

/** Progress for the study-card artifact. */
export interface StudyCardProgress {
  total: number
  known: number
  review: number
  unmarked: number
}

/** Progress for the interview-question artifact. */
export interface InterviewQuestionProgress {
  total: number
  confident: number
  review: number
  unmarked: number
}

/** Per-artifact totals for the whole kit. Missing artifacts report zero. */
export interface StudyProgress {
  questionCards: QuestionCardProgress
  studyCards: StudyCardProgress
  interviewQuestions: InterviewQuestionProgress
}

/** Weak item ids, grouped by the artifact that owns them. */
export interface WeakSpots {
  questionCards: string[]
  studyCards: string[]
  interviewQuestions: string[]
}

function questionCardProgress(kit: StudyKit): QuestionCardProgress {
  const cards = kit.questionCards?.cards ?? []
  const attempts = kit.questionCards?.attempts ?? {}

  let attempted = 0
  let correct = 0
  for (const card of cards) {
    const attempt = attempts[card.id]
    if (!attempt) continue
    attempted += 1
    if (attempt.correct) correct += 1
  }

  return {
    total: cards.length,
    attempted,
    correct,
    incorrect: attempted - correct,
  }
}

function studyCardProgress(kit: StudyKit): StudyCardProgress {
  const cards = kit.studyCards?.cards ?? []
  const marks = kit.studyCards?.marks ?? {}

  let known = 0
  let review = 0
  for (const card of cards) {
    const mark = marks[card.id]
    if (mark === 'known') known += 1
    else if (mark === 'review') review += 1
  }

  return { total: cards.length, known, review, unmarked: cards.length - known - review }
}

function interviewQuestionProgress(kit: StudyKit): InterviewQuestionProgress {
  const questions = kit.interviewQuestions?.questions ?? []
  const marks = kit.interviewQuestions?.marks ?? {}

  let confident = 0
  let review = 0
  for (const question of questions) {
    const mark = marks[question.id]
    if (mark === 'confident') confident += 1
    else if (mark === 'review') review += 1
  }

  return {
    total: questions.length,
    confident,
    review,
    unmarked: questions.length - confident - review,
  }
}

/** Compute per-artifact totals from the persisted kit. */
export function studyProgress(kit: StudyKit): StudyProgress {
  return {
    questionCards: questionCardProgress(kit),
    studyCards: studyCardProgress(kit),
    interviewQuestions: interviewQuestionProgress(kit),
  }
}

/**
 * List the ids that need another look: questions whose latest attempt was
 * incorrect, cards marked `review`, and interview questions marked `review`.
 */
export function weakSpots(kit: StudyKit): WeakSpots {
  const attempts = kit.questionCards?.attempts ?? {}
  const questionCards = (kit.questionCards?.cards ?? [])
    .filter((card) => {
      const attempt = attempts[card.id]
      return attempt !== undefined && !attempt.correct
    })
    .map((card) => card.id)

  const studyCardMarks = kit.studyCards?.marks ?? {}
  const studyCards = (kit.studyCards?.cards ?? [])
    .filter((card) => studyCardMarks[card.id] === 'review')
    .map((card) => card.id)

  const interviewMarks = kit.interviewQuestions?.marks ?? {}
  const interviewQuestions = (kit.interviewQuestions?.questions ?? [])
    .filter((question) => interviewMarks[question.id] === 'review')
    .map((question) => question.id)

  return { questionCards, studyCards, interviewQuestions }
}

/** Total number of weak items across every artifact. */
export function weakSpotCount(spots: WeakSpots): number {
  return (
    spots.questionCards.length + spots.studyCards.length + spots.interviewQuestions.length
  )
}
