/**
 * Tolerant parsing and defensive normalization for generated study artifacts.
 *
 * The LLM contract is JSON, but models are not reliable JSON generators, so
 * extraction reuses the roadmap parser's balanced-brace scanner. Validation is
 * strict about the things the UI relies on — unique ids, non-empty text, a
 * valid answer shape, and a single-root, acyclic mind map — and ignores unknown
 * fields. A malformed reply never reaches a component and never replaces the
 * previous good artifact.
 *
 * `normalizeStudyKit()` is the storage-side counterpart: it drops invalid
 * entries, folds duplicates, truncates over-long text and caps collection sizes
 * instead of trusting whatever `localStorage` happens to hold.
 */
import { extractJsonCandidate } from '@/utils/roadmap/parse-roadmap'
import type {
  CheatSheet,
  CheatSheetSection,
  InterviewMark,
  InterviewQuestion,
  InterviewQuestionSet,
  MindMap,
  MindMapNode,
  ParsedStudyArtifact,
  QuestionCard,
  QuestionCardSet,
  StudyArtifactId,
  StudyCard,
  StudyCardMark,
  StudyCardSet,
  StudyKit,
  StudyParseResult,
} from '@/types/study'

/** Longest text kept for prompts, answers and explanations. */
export const MAX_STUDY_TEXT = 2000

/** Longest id kept for a card or mind-map node. */
export const MAX_STUDY_ID = 80

/** Longest mind-map label before it is truncated. */
export const MAX_MIND_MAP_LABEL = 160

/** Collection caps, so a hostile payload cannot exhaust memory or the rail. */
export const MAX_QUESTION_CARDS = 60
export const MAX_INTERVIEW_QUESTIONS = 40
export const MAX_STUDY_CARDS = 120
export const MAX_MIND_MAP_NODES = 200
export const MAX_MIND_MAP_DEPTH = 16

/** Longest cheat-sheet section title before it is truncated. */
export const MAX_CHEAT_SHEET_TITLE = 160
export const MAX_CHEAT_SHEET_SECTIONS = 40
export const MAX_CHEAT_SHEET_POINTS = 80

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : value.slice(0, max).trimEnd()
}

/** Read a required, non-blank string; record an error and return `undefined` otherwise. */
function readString(
  value: unknown,
  field: string,
  errors: string[],
  max = MAX_STUDY_TEXT,
): string | undefined {
  if (typeof value !== 'string') {
    errors.push(`${field} must be a string`)
    return undefined
  }
  const trimmed = truncate(value.trim(), max)
  if (trimmed.length === 0) {
    errors.push(`${field} must not be blank`)
    return undefined
  }
  return trimmed
}

/** Optional string: absent is fine, present-but-not-a-string is an error. */
function readOptionalString(
  value: unknown,
  field: string,
  errors: string[],
  max = MAX_STUDY_TEXT,
): string | undefined {
  if (value === undefined || value === null) return undefined
  return readString(value, field, errors, max)
}

function readId(value: unknown, field: string, errors: string[]): string | undefined {
  return readString(value, field, errors, MAX_STUDY_ID)
}

function readStringArray(
  value: unknown,
  field: string,
  errors: string[],
  options: { required: boolean; max?: number } = { required: true },
): string[] | undefined {
  if (value === undefined || value === null) {
    if (options.required) errors.push(`${field} must be an array`)
    return options.required ? undefined : []
  }
  if (!Array.isArray(value)) {
    errors.push(`${field} must be an array`)
    return undefined
  }

  const max = options.max ?? MAX_STUDY_TEXT
  const values: string[] = []
  let ok = true
  value.forEach((item, index) => {
    const text = readString(item, `${field}[${index}]`, errors, max)
    if (text === undefined) ok = false
    else values.push(text)
  })
  return ok ? values : undefined
}

function readRecord(value: unknown, field: string, errors: string[]): Record<string, unknown> | undefined {
  if (!isPlainObject(value)) {
    errors.push(`${field} must be an object`)
    return undefined
  }
  return value
}

/** Find the collection behind either `{ key: [...] }` or a bare array. */
function readCollection(
  candidate: unknown,
  key: string,
  field: string,
  errors: string[],
): unknown[] | undefined {
  if (Array.isArray(candidate)) return candidate
  if (!isPlainObject(candidate)) {
    errors.push(`${field} must be an object or an array`)
    return undefined
  }
  if (!Array.isArray(candidate[key])) {
    errors.push(`${field}.${key} must be an array`)
    return undefined
  }
  return candidate[key]
}

function validateQuestionCard(
  raw: unknown,
  index: number,
  ids: Set<string>,
  errors: string[],
): QuestionCard | undefined {
  const at = `cards[${index}]`
  if (!isPlainObject(raw)) {
    errors.push(`${at} must be an object`)
    return undefined
  }

  const id = readId(raw.id, `${at}.id`, errors)
  if (id !== undefined) {
    if (ids.has(id)) errors.push(`${at}.id "${id}" is duplicated`)
    ids.add(id)
  }

  const prompt = readString(raw.prompt, `${at}.prompt`, errors)
  const kind = raw.kind === 'choice' || raw.kind === 'input' ? raw.kind : undefined
  if (kind === undefined) errors.push(`${at}.kind must be "choice" or "input"`)

  let choices: string[] | undefined
  if (kind === 'choice') {
    choices = readStringArray(raw.choices, `${at}.choices`, errors, { required: true })
    if (choices !== undefined) {
      if (choices.length < 2) errors.push(`${at}.choices must contain at least two options`)
      const seen = new Set<string>()
      for (const choice of choices) {
        if (seen.has(choice)) errors.push(`${at}.choices contains duplicate "${choice}"`)
        seen.add(choice)
      }
    }
  }

  const answer = readString(raw.answer, `${at}.answer`, errors)
  if (kind === 'choice' && answer !== undefined && choices !== undefined) {
    if (!choices.includes(answer)) {
      errors.push(`${at}.answer must match one of the choices`)
    }
  }

  const acceptedAnswers = readStringArray(raw.acceptedAnswers, `${at}.acceptedAnswers`, errors, {
    required: false,
  })
  const explanation = readOptionalString(raw.explanation, `${at}.explanation`, errors)

  if (id === undefined || prompt === undefined || kind === undefined || answer === undefined) {
    return undefined
  }

  return {
    id,
    prompt,
    kind,
    ...(kind === 'choice' && choices ? { choices } : {}),
    answer,
    ...(acceptedAnswers && acceptedAnswers.length > 0 ? { acceptedAnswers } : {}),
    ...(explanation !== undefined ? { explanation } : {}),
  }
}

function validateInterviewQuestion(
  raw: unknown,
  index: number,
  ids: Set<string>,
  errors: string[],
): InterviewQuestion | undefined {
  const at = `questions[${index}]`
  if (!isPlainObject(raw)) {
    errors.push(`${at} must be an object`)
    return undefined
  }

  const id = readId(raw.id, `${at}.id`, errors)
  if (id !== undefined) {
    if (ids.has(id)) errors.push(`${at}.id "${id}" is duplicated`)
    ids.add(id)
  }

  const question = readString(raw.question, `${at}.question`, errors)
  const answer = readString(raw.answer, `${at}.answer`, errors)
  const tips = readStringArray(raw.tips, `${at}.tips`, errors, { required: false }) ?? []

  if (id === undefined || question === undefined || answer === undefined) return undefined
  return { id, question, answer, tips }
}

function validateStudyCard(
  raw: unknown,
  index: number,
  ids: Set<string>,
  errors: string[],
): StudyCard | undefined {
  const at = `cards[${index}]`
  if (!isPlainObject(raw)) {
    errors.push(`${at} must be an object`)
    return undefined
  }

  const id = readId(raw.id, `${at}.id`, errors)
  if (id !== undefined) {
    if (ids.has(id)) errors.push(`${at}.id "${id}" is duplicated`)
    ids.add(id)
  }

  const front = readString(raw.front, `${at}.front`, errors)
  const back = readString(raw.back, `${at}.back`, errors)

  if (id === undefined || front === undefined || back === undefined) return undefined
  return { id, front, back }
}

interface MindMapWalk {
  ids: Set<string>
  count: number
  errors: string[]
}

function validateMindMapNode(
  raw: unknown,
  path: string,
  depth: number,
  walk: MindMapWalk,
): MindMapNode | undefined {
  if (!isPlainObject(raw)) {
    walk.errors.push(`${path} must be an object`)
    return undefined
  }
  if (depth > MAX_MIND_MAP_DEPTH) {
    walk.errors.push(`${path} exceeds the maximum mind-map depth of ${MAX_MIND_MAP_DEPTH}`)
    return undefined
  }
  walk.count += 1
  if (walk.count > MAX_MIND_MAP_NODES) {
    walk.errors.push(`mind map exceeds the maximum of ${MAX_MIND_MAP_NODES} nodes`)
    return undefined
  }

  const id = readId(raw.id, `${path}.id`, walk.errors)
  if (id !== undefined) {
    if (walk.ids.has(id)) walk.errors.push(`${path}.id "${id}" is duplicated`)
    walk.ids.add(id)
  }
  const label = readString(raw.label, `${path}.label`, walk.errors, MAX_MIND_MAP_LABEL)

  let children: MindMapNode[] | undefined
  if (raw.children !== undefined && !Array.isArray(raw.children)) {
    walk.errors.push(`${path}.children must be an array`)
  } else {
    children = []
    const rawChildren = Array.isArray(raw.children) ? raw.children : []
    rawChildren.forEach((child, index) => {
      const next = validateMindMapNode(child, `${path}.children[${index}]`, depth + 1, walk)
      if (next !== undefined) children?.push(next)
    })
  }

  if (id === undefined || label === undefined || children === undefined) return undefined
  return { id, label, children }
}

function failure(
  reason: 'schema',
  errors: string[],
  message?: string,
): StudyParseResult {
  return {
    ok: false,
    reason,
    message:
      message ??
      (errors.length === 1
        ? errors[0]
        : `The generated content has ${errors.length} problems.`),
    errors,
  }
}

function validateQuestionCards(candidate: unknown): StudyParseResult {
  const errors: string[] = []
  const raw = readCollection(candidate, 'cards', 'question cards', errors)
  if (raw === undefined) return failure('schema', errors)
  if (raw.length === 0) return failure('schema', ['cards must contain at least one card'])
  if (raw.length > MAX_QUESTION_CARDS) {
    return failure('schema', [`cards must contain at most ${MAX_QUESTION_CARDS} cards`])
  }

  const ids = new Set<string>()
  const cards: QuestionCard[] = []
  raw.forEach((item, index) => {
    const card = validateQuestionCard(item, index, ids, errors)
    if (card !== undefined) cards.push(card)
  })

  if (errors.length > 0 || cards.length === 0) return failure('schema', errors)
  return { ok: true, artifact: { kind: 'question-cards', cards } }
}

function validateInterviewQuestions(candidate: unknown): StudyParseResult {
  const errors: string[] = []
  const raw = readCollection(candidate, 'questions', 'interview questions', errors)
  if (raw === undefined) return failure('schema', errors)
  if (raw.length === 0) {
    return failure('schema', ['questions must contain at least one question'])
  }
  if (raw.length > MAX_INTERVIEW_QUESTIONS) {
    return failure('schema', [
      `questions must contain at most ${MAX_INTERVIEW_QUESTIONS} questions`,
    ])
  }

  const ids = new Set<string>()
  const questions: InterviewQuestion[] = []
  raw.forEach((item, index) => {
    const question = validateInterviewQuestion(item, index, ids, errors)
    if (question !== undefined) questions.push(question)
  })

  if (errors.length > 0 || questions.length === 0) return failure('schema', errors)
  return { ok: true, artifact: { kind: 'interview-questions', questions } }
}

function validateStudyCards(candidate: unknown): StudyParseResult {
  const errors: string[] = []
  const raw = readCollection(candidate, 'cards', 'study cards', errors)
  if (raw === undefined) return failure('schema', errors)
  if (raw.length === 0) return failure('schema', ['cards must contain at least one card'])
  if (raw.length > MAX_STUDY_CARDS) {
    return failure('schema', [`cards must contain at most ${MAX_STUDY_CARDS} cards`])
  }

  const ids = new Set<string>()
  const cards: StudyCard[] = []
  raw.forEach((item, index) => {
    const card = validateStudyCard(item, index, ids, errors)
    if (card !== undefined) cards.push(card)
  })

  if (errors.length > 0 || cards.length === 0) return failure('schema', errors)
  return { ok: true, artifact: { kind: 'study-cards', cards } }
}

function validateMindMap(candidate: unknown): StudyParseResult {
  const errors: string[] = []
  const record = isPlainObject(candidate) ? candidate : undefined
  // Accept `{ root: {...} }` (the documented contract) and a bare node.
  const rawRoot = record && 'root' in record ? record.root : candidate
  if (!isPlainObject(rawRoot)) {
    return failure('schema', ['mind map must be an object with a root node'])
  }

  const walk: MindMapWalk = { ids: new Set<string>(), count: 0, errors }
  const root = validateMindMapNode(rawRoot, 'root', 0, walk)
  if (root === undefined || errors.length > 0) return failure('schema', errors)
  return { ok: true, artifact: { kind: 'mind-map', mindMap: { root } } }
}

function validateCheatSheetSection(
  raw: unknown,
  index: number,
  errors: string[],
): CheatSheetSection | undefined {
  const at = `sections[${index}]`
  if (!isPlainObject(raw)) {
    errors.push(`${at} must be an object`)
    return undefined
  }

  const title = readString(raw.title, `${at}.title`, errors, MAX_CHEAT_SHEET_TITLE)
  const points = readStringArray(raw.points, `${at}.points`, errors, { required: true })
  if (points !== undefined && points.length === 0) {
    errors.push(`${at}.points must contain at least one point`)
    return undefined
  }

  if (title === undefined || points === undefined) return undefined
  return { title, points }
}

function validateCheatSheet(candidate: unknown): StudyParseResult {
  const errors: string[] = []
  const raw = readCollection(candidate, 'sections', 'cheat sheet', errors)
  if (raw === undefined) return failure('schema', errors)
  if (raw.length === 0) {
    return failure('schema', ['sections must contain at least one section'])
  }
  if (raw.length > MAX_CHEAT_SHEET_SECTIONS) {
    return failure('schema', [
      `sections must contain at most ${MAX_CHEAT_SHEET_SECTIONS} sections`,
    ])
  }

  const sections: CheatSheetSection[] = []
  let pointCount = 0
  raw.forEach((item, index) => {
    const section = validateCheatSheetSection(item, index, errors)
    if (section !== undefined) {
      pointCount += section.points.length
      sections.push(section)
    }
  })

  if (pointCount > MAX_CHEAT_SHEET_POINTS) {
    errors.push(`cheat sheet must contain at most ${MAX_CHEAT_SHEET_POINTS} points`)
  }

  if (errors.length > 0 || sections.length === 0) return failure('schema', errors)
  return { ok: true, artifact: { kind: 'cheat-sheet', cheatSheet: { sections } } }
}

/**
 * Turn an assistant reply into a validated artifact for `artifactId`.
 *
 * Never throws: extraction, `JSON.parse` and validation failures all become
 * `{ ok: false }` with a reason, a plain-language message and per-field errors.
 */
export function parseStudyArtifact(
  artifactId: StudyArtifactId,
  text: string,
): StudyParseResult {
  try {
    const candidate = extractJsonCandidate(text)
    if (candidate === undefined) {
      return {
        ok: false,
        reason: 'no-json',
        message: 'The reply does not contain a JSON object.',
      }
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(candidate)
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'unknown parse error'
      return {
        ok: false,
        reason: 'invalid-json',
        message: `The reply contains malformed JSON: ${detail}`,
        errors: [detail],
      }
    }

    switch (artifactId) {
      case 'question-cards':
        return validateQuestionCards(parsed)
      case 'interview-questions':
        return validateInterviewQuestions(parsed)
      case 'study-cards':
        return validateStudyCards(parsed)
      case 'mind-map':
        return validateMindMap(parsed)
      case 'cheat-sheet':
        return validateCheatSheet(parsed)
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'unknown validation error'
    return {
      ok: false,
      reason: 'schema',
      message: `The generated content could not be validated: ${detail}`,
      errors: [detail],
    }
  }
}

/** Convert one parsed artifact into the patch a session stores. */
export function studyKitPatchFromArtifact(
  artifact: ParsedStudyArtifact,
): Pick<
  StudyKit,
  'questionCards' | 'interviewQuestions' | 'studyCards' | 'mindMap' | 'cheatSheet'
> {
  switch (artifact.kind) {
    case 'question-cards':
      return { questionCards: { cards: artifact.cards, attempts: {} } }
    case 'interview-questions':
      return { interviewQuestions: { questions: artifact.questions, marks: {} } }
    case 'study-cards':
      return { studyCards: { cards: artifact.cards, marks: {} } }
    case 'mind-map':
      return { mindMap: artifact.mindMap }
    case 'cheat-sheet':
      return { cheatSheet: artifact.cheatSheet }
  }
}

/* ------------------------------------------------------------------------- */
/* Storage-side normalization                                                */
/* ------------------------------------------------------------------------- */

function normalizeQuestionCard(raw: unknown): QuestionCard | undefined {
  if (!isPlainObject(raw)) return undefined
  const id = typeof raw.id === 'string' ? truncate(raw.id.trim(), MAX_STUDY_ID) : ''
  const prompt = typeof raw.prompt === 'string' ? truncate(raw.prompt.trim(), MAX_STUDY_TEXT) : ''
  const kind = raw.kind === 'choice' || raw.kind === 'input' ? raw.kind : undefined
  const answer = typeof raw.answer === 'string' ? truncate(raw.answer.trim(), MAX_STUDY_TEXT) : ''
  if (!id || !prompt || !kind || !answer) return undefined

  const choices = Array.isArray(raw.choices)
    ? raw.choices
        .filter((choice): choice is string => typeof choice === 'string')
        .map((choice) => truncate(choice.trim(), MAX_STUDY_TEXT))
        .filter((choice) => choice.length > 0)
    : undefined

  if (kind === 'choice') {
    if (!choices || choices.length < 2 || !choices.includes(answer)) return undefined
  }

  const acceptedAnswers = Array.isArray(raw.acceptedAnswers)
    ? raw.acceptedAnswers
        .filter((entry): entry is string => typeof entry === 'string')
        .map((entry) => truncate(entry.trim(), MAX_STUDY_TEXT))
        .filter((entry) => entry.length > 0)
    : undefined
  const explanation =
    typeof raw.explanation === 'string'
      ? truncate(raw.explanation.trim(), MAX_STUDY_TEXT)
      : undefined

  return {
    id,
    prompt,
    kind,
    ...(kind === 'choice' && choices ? { choices } : {}),
    answer,
    ...(acceptedAnswers && acceptedAnswers.length > 0 ? { acceptedAnswers } : {}),
    ...(explanation ? { explanation } : {}),
  }
}

function normalizeAttempts(raw: unknown, cards: QuestionCard[]): QuestionCardSet['attempts'] {
  if (!isPlainObject(raw)) return {}
  const known = new Set(cards.map((card) => card.id))
  const attempts: QuestionCardSet['attempts'] = {}
  for (const [id, value] of Object.entries(raw)) {
    if (!known.has(id) || !isPlainObject(value)) continue
    if (typeof value.answer !== 'string' || typeof value.correct !== 'boolean') continue
    const answer = truncate(value.answer.trim(), MAX_STUDY_TEXT)
    if (!answer) continue
    attempts[id] = { answer, correct: value.correct }
  }
  return attempts
}

function normalizeQuestionCards(raw: unknown): QuestionCardSet | undefined {
  if (!isPlainObject(raw) || !Array.isArray(raw.cards)) return undefined
  const seen = new Set<string>()
  const cards: QuestionCard[] = []
  for (const entry of raw.cards) {
    if (cards.length >= MAX_QUESTION_CARDS) break
    const card = normalizeQuestionCard(entry)
    if (!card || seen.has(card.id)) continue
    seen.add(card.id)
    cards.push(card)
  }
  if (cards.length === 0) return undefined
  return { cards, attempts: normalizeAttempts(raw.attempts, cards) }
}

function normalizeInterviewQuestion(raw: unknown): InterviewQuestion | undefined {
  if (!isPlainObject(raw)) return undefined
  const id = typeof raw.id === 'string' ? truncate(raw.id.trim(), MAX_STUDY_ID) : ''
  const question =
    typeof raw.question === 'string' ? truncate(raw.question.trim(), MAX_STUDY_TEXT) : ''
  const answer = typeof raw.answer === 'string' ? truncate(raw.answer.trim(), MAX_STUDY_TEXT) : ''
  if (!id || !question || !answer) return undefined

  const tips = Array.isArray(raw.tips)
    ? raw.tips
        .filter((tip): tip is string => typeof tip === 'string')
        .map((tip) => truncate(tip.trim(), MAX_STUDY_TEXT))
        .filter((tip) => tip.length > 0)
    : []

  return { id, question, answer, tips }
}

function normalizeMarks<T extends string>(
  raw: unknown,
  allowedIds: Set<string>,
  values: readonly T[],
): Record<string, T> {
  if (!isPlainObject(raw)) return {}
  const marks: Record<string, T> = {}
  for (const [id, value] of Object.entries(raw)) {
    if (!allowedIds.has(id)) continue
    if (typeof value !== 'string' || !(values as readonly string[]).includes(value)) continue
    marks[id] = value as T
  }
  return marks
}

function normalizeInterviewQuestions(raw: unknown): InterviewQuestionSet | undefined {
  if (!isPlainObject(raw) || !Array.isArray(raw.questions)) return undefined
  const seen = new Set<string>()
  const questions: InterviewQuestion[] = []
  for (const entry of raw.questions) {
    if (questions.length >= MAX_INTERVIEW_QUESTIONS) break
    const question = normalizeInterviewQuestion(entry)
    if (!question || seen.has(question.id)) continue
    seen.add(question.id)
    questions.push(question)
  }
  if (questions.length === 0) return undefined
  const marks = normalizeMarks<InterviewMark>(raw.marks, seen, ['confident', 'review'])
  return { questions, marks }
}

function normalizeStudyCard(raw: unknown): StudyCard | undefined {
  if (!isPlainObject(raw)) return undefined
  const id = typeof raw.id === 'string' ? truncate(raw.id.trim(), MAX_STUDY_ID) : ''
  const front = typeof raw.front === 'string' ? truncate(raw.front.trim(), MAX_STUDY_TEXT) : ''
  const back = typeof raw.back === 'string' ? truncate(raw.back.trim(), MAX_STUDY_TEXT) : ''
  if (!id || !front || !back) return undefined
  return { id, front, back }
}

function normalizeStudyCards(raw: unknown): StudyCardSet | undefined {
  if (!isPlainObject(raw) || !Array.isArray(raw.cards)) return undefined
  const seen = new Set<string>()
  const cards: StudyCard[] = []
  for (const entry of raw.cards) {
    if (cards.length >= MAX_STUDY_CARDS) break
    const card = normalizeStudyCard(entry)
    if (!card || seen.has(card.id)) continue
    seen.add(card.id)
    cards.push(card)
  }
  if (cards.length === 0) return undefined
  const marks = normalizeMarks<StudyCardMark>(raw.marks, seen, ['known', 'review'])
  return { cards, marks }
}

function normalizeMindMapNode(
  raw: unknown,
  depth: number,
  ids: Set<string>,
  budget: { count: number },
): MindMapNode | undefined {
  if (!isPlainObject(raw)) return undefined
  if (depth > MAX_MIND_MAP_DEPTH || budget.count >= MAX_MIND_MAP_NODES) return undefined

  const id = typeof raw.id === 'string' ? truncate(raw.id.trim(), MAX_STUDY_ID) : ''
  const label =
    typeof raw.label === 'string'
      ? truncate(raw.label.trim(), MAX_MIND_MAP_LABEL)
      : ''
  if (!id || !label || ids.has(id)) return undefined

  ids.add(id)
  budget.count += 1

  const children: MindMapNode[] = []
  if (Array.isArray(raw.children)) {
    for (const child of raw.children) {
      if (budget.count >= MAX_MIND_MAP_NODES) break
      const normalized = normalizeMindMapNode(child, depth + 1, ids, budget)
      if (normalized) children.push(normalized)
    }
  }

  return { id, label, children }
}

function normalizeMindMap(raw: unknown): MindMap | undefined {
  if (!isPlainObject(raw)) return undefined
  const rawRoot = 'root' in raw ? raw.root : raw
  const root = normalizeMindMapNode(rawRoot, 0, new Set<string>(), { count: 0 })
  return root ? { root } : undefined
}

function normalizeCheatSheetSection(raw: unknown): CheatSheetSection | undefined {
  if (!isPlainObject(raw)) return undefined
  const title =
    typeof raw.title === 'string'
      ? truncate(raw.title.trim(), MAX_CHEAT_SHEET_TITLE)
      : ''
  if (!title) return undefined

  const points = Array.isArray(raw.points)
    ? raw.points
        .filter((point): point is string => typeof point === 'string')
        .map((point) => truncate(point.trim(), MAX_STUDY_TEXT))
        .filter((point) => point.length > 0)
    : []
  if (points.length === 0) return undefined

  return { title, points }
}

function normalizeCheatSheet(raw: unknown): CheatSheet | undefined {
  if (!isPlainObject(raw) || !Array.isArray(raw.sections)) return undefined

  const sections: CheatSheetSection[] = []
  let pointCount = 0
  for (const entry of raw.sections) {
    if (sections.length >= MAX_CHEAT_SHEET_SECTIONS) break
    if (pointCount >= MAX_CHEAT_SHEET_POINTS) break
    const section = normalizeCheatSheetSection(entry)
    if (!section) continue

    const room = MAX_CHEAT_SHEET_POINTS - pointCount
    const points = section.points.slice(0, room)
    pointCount += points.length
    sections.push({ title: section.title, points })
  }

  if (sections.length === 0) return undefined
  return { sections }
}

/**
 * Normalize an arbitrary persisted value into a `StudyKit`.
 *
 * Unknown fields, wrong types, empty strings, duplicate ids and over-long text
 * are dropped or truncated; an invalid artifact is omitted while its siblings
 * survive. Always returns an object, never throws.
 */
export function normalizeStudyKit(value: unknown): StudyKit {
  if (!isPlainObject(value)) return {}

  const kit: StudyKit = {}
  const questionCards = normalizeQuestionCards(value.questionCards)
  if (questionCards) kit.questionCards = questionCards
  const interviewQuestions = normalizeInterviewQuestions(value.interviewQuestions)
  if (interviewQuestions) kit.interviewQuestions = interviewQuestions
  const studyCards = normalizeStudyCards(value.studyCards)
  if (studyCards) kit.studyCards = studyCards
  const mindMap = normalizeMindMap(value.mindMap)
  if (mindMap) kit.mindMap = mindMap
  const cheatSheet = normalizeCheatSheet(value.cheatSheet)
  if (cheatSheet) kit.cheatSheet = cheatSheet
  return kit
}
