/**
 * Study-kit contract for a chat session.
 *
 * A `StudyKit` is the set of artifacts generated from one roadmap session:
 * question cards, interview questions, study cards, a mind map and a cheat
 * sheet. It lives on `ChatSession.studyKit` and is persisted with the session,
 * so a reload or a session switch restores every artifact together with the
 * learner's progress.
 *
 * The shapes here are deliberately plain JSON: they are written by an LLM,
 * validated by `parse-study.ts`, normalized on load by the session store and
 * rendered by the study components. Nothing in this module touches the DOM,
 * storage or React.
 */

/** The six actions offered by the study-tools column. */
export type StudyToolId =
  | 'question-cards'
  | 'interview-questions'
  | 'study-cards'
  | 'mind-map'
  | 'cheat-sheet'
  | 'resume-pdf'

/** The five actions that generate and persist an artifact. */
export type StudyArtifactId = Exclude<StudyToolId, 'resume-pdf'>

/**
 * The render order of the rail's option buttons.
 *
 * Learning tools come first and the Resume PDF action is last, so the rail
 * reads as a study loop before it reads as an export menu.
 */
export const STUDY_TOOL_IDS: readonly StudyToolId[] = [
  'question-cards',
  'interview-questions',
  'study-cards',
  'mind-map',
  'cheat-sheet',
  'resume-pdf',
]

/** The five artifact generators, in rail order. */
export const STUDY_ARTIFACT_IDS: readonly StudyArtifactId[] = [
  'question-cards',
  'interview-questions',
  'study-cards',
  'mind-map',
  'cheat-sheet',
]

/** Multiple-choice or free-text answer. */
export type QuestionCardKind = 'choice' | 'input'

/** One practice question generated from the roadmap. */
export interface QuestionCard {
  /** Unique within the set; generated as a kebab-case id. */
  id: string
  prompt: string
  kind: QuestionCardKind
  /** Two or more options for a choice card; absent for input cards. */
  choices?: string[]
  /** Canonical correct answer (a choice text, or the expected free-text answer). */
  answer: string
  /** Extra accepted spellings for free-text answers. */
  acceptedAnswers?: string[]
  /** Shown after checking, or when the answer is revealed. */
  explanation?: string
}

/** One graded attempt at a question card. */
export interface QuestionAttempt {
  /** What the learner submitted. */
  answer: string
  correct: boolean
}

/** Attempts keyed by question-card id; survives reloads. */
export type QuestionAttempts = Record<string, QuestionAttempt>

/** Generated question cards plus the learner's progress. */
export interface QuestionCardSet {
  cards: QuestionCard[]
  attempts: QuestionAttempts
}

/** One interview question with a model answer and coaching tips. */
export interface InterviewQuestion {
  id: string
  question: string
  answer: string
  tips: string[]
}

/** Self-assessment mark for an interview question. */
export type InterviewMark = 'confident' | 'review'

/** Self-marks keyed by interview-question id. */
export type InterviewMarks = Record<string, InterviewMark>

/** Generated interview questions plus the learner's self-marks. */
export interface InterviewQuestionSet {
  questions: InterviewQuestion[]
  marks: InterviewMarks
}

/** One flip card. */
export interface StudyCard {
  id: string
  front: string
  back: string
}

/** Known/review mark for a study card. */
export type StudyCardMark = 'known' | 'review'

/** Marks keyed by study-card id. */
export type StudyCardMarks = Record<string, StudyCardMark>

/** Generated study cards plus the learner's marks. */
export interface StudyCardSet {
  cards: StudyCard[]
  marks: StudyCardMarks
}

/** One node of the generated mind map. */
export interface MindMapNode {
  id: string
  label: string
  children: MindMapNode[]
}

/** A single-root mind map generated from the roadmap hierarchy. */
export interface MindMap {
  root: MindMapNode
}

/** One titled section of a cheat sheet. */
export interface CheatSheetSection {
  /** Short section title, e.g. "Borrowing rules". */
  title: string
  /** Non-empty bullet points for this section. */
  points: string[]
}

/** A condensed reference sheet, grouped into titled sections. */
export interface CheatSheet {
  sections: CheatSheetSection[]
}

/** Everything persisted on a session by the study-tools column. */
export interface StudyKit {
  questionCards?: QuestionCardSet
  interviewQuestions?: InterviewQuestionSet
  studyCards?: StudyCardSet
  mindMap?: MindMap
  cheatSheet?: CheatSheet
}

/** A partial update merged into a session's study kit. */
export type StudyKitPatch = Partial<StudyKit>

/** A generated artifact after validation, discriminated by its kind. */
export type ParsedStudyArtifact =
  | { kind: 'question-cards'; cards: QuestionCard[] }
  | { kind: 'interview-questions'; questions: InterviewQuestion[] }
  | { kind: 'study-cards'; cards: StudyCard[] }
  | { kind: 'mind-map'; mindMap: MindMap }
  | { kind: 'cheat-sheet'; cheatSheet: CheatSheet }

/** Why a study artifact could not be parsed. */
export type StudyParseErrorReason = 'no-json' | 'invalid-json' | 'schema'

/** Discriminated result of parsing one generated artifact. */
export type StudyParseResult =
  | { ok: true; artifact: ParsedStudyArtifact }
  | {
      ok: false
      reason: StudyParseErrorReason
      /** Plain-language summary, safe to show in the UI. */
      message: string
      /** Per-field details, when the validator found them. */
      errors?: string[]
    }
