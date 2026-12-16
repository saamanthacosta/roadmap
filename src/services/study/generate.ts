/**
 * One-shot study-artifact generation.
 *
 * Generation deliberately reuses the headless streaming engine
 * (`createChatStream`) instead of inventing a second provider path: the same
 * registry, config injection, abort and error mapping apply, and no React hook
 * is involved. The settled reply is parsed with `parseStudyArtifact()`, so a
 * malformed reply is a typed failure and the caller keeps the previous good
 * artifact.
 */
import type { ProviderConfig, ProviderErrorCode } from '@/services/llm/types'
import type { Roadmap } from '@/types/roadmap'
import type { LlmSettings } from '@/services/settings/llm-settings'
import { isConfigured } from '@/services/settings/llm-settings'
import {
  createChatStream,
  type ChatStreamStatus,
  type FrameScheduler,
} from '@/services/streaming/chat-stream'
import type { RoadmapChatMessage } from '@/hooks/streaming/use-chat-stream'
import { parseStudyArtifact } from '@/utils/study/parse-study'
import {
  ANSWER_FEEDBACK_SYSTEM_PROMPT,
  buildAnswerFeedbackPrompt,
  buildStudySystemPrompt,
  buildStudyUserPrompt,
} from '@/utils/study/prompts'
import type {
  ParsedStudyArtifact,
  QuestionCard,
  StudyArtifactId,
} from '@/types/study'

/** Why generation could not produce a validated artifact. */
export type StudyGenerationFailureReason =
  | 'not-configured'
  | 'aborted'
  | 'error'
  | 'parse'

/** Discriminated result of one generation run. */
export type StudyGenerationResult =
  | { ok: true; artifact: ParsedStudyArtifact }
  | {
      ok: false
      reason: StudyGenerationFailureReason
      /** Plain-language message safe to show in the rail. */
      message: string
      errorCode?: ProviderErrorCode
      errorStatus?: number
      errors?: string[]
    }

export interface StudyGenerationOptions {
  artifact: StudyArtifactId
  settings: LlmSettings
  /** Latest settled roadmap in the session; generation is disabled without it. */
  roadmap: Roadmap
  /** Recent transcript turns used as context. */
  transcript: RoadmapChatMessage[]
  signal?: AbortSignal
  /** Injected scheduler, mainly for deterministic tests. */
  scheduler?: FrameScheduler
}

function toProviderConfig(settings: LlmSettings): ProviderConfig {
  return {
    apiKey: settings.apiKey,
    baseUrl: settings.baseUrl,
    model: settings.model,
  }
}

function failureFromStream(
  status: ChatStreamStatus,
  error: string | undefined,
): StudyGenerationResult {
  if (status === 'stopped') {
    return {
      ok: false,
      reason: 'aborted',
      message: 'Generation was stopped before the artifact was ready.',
    }
  }
  return {
    ok: false,
    reason: 'error',
    message: error ?? 'The provider did not return a usable reply.',
  }
}

/**
 * Generate and validate one artifact from the latest roadmap.
 *
 * Never throws: provider failures, aborts and parse failures are all returned
 * as `{ ok: false }` with a reason the rail can render.
 */
export async function generateStudyArtifact(
  options: StudyGenerationOptions,
): Promise<StudyGenerationResult> {
  const { artifact, settings, roadmap, transcript, signal, scheduler } = options

  if (!isConfigured(settings)) {
    return {
      ok: false,
      reason: 'not-configured',
      message: 'Add a provider key in AI settings before generating study material.',
    }
  }

  const stream = createChatStream({
    providerId: settings.providerId,
    config: toProviderConfig(settings),
    request: {
      messages: [
        { role: 'system', content: buildStudySystemPrompt(artifact) },
        {
          role: 'user',
          content: buildStudyUserPrompt({ artifact, roadmap, transcript }),
        },
      ],
    },
    ...(signal ? { signal } : {}),
    ...(scheduler ? { scheduler } : {}),
  })

  const final = await stream.start()

  if (final.status !== 'done') {
    const result = failureFromStream(final.status, final.error)
    if (result.ok === false && final.status === 'error') {
      if (final.errorCode) result.errorCode = final.errorCode
      if (final.errorStatus !== undefined) result.errorStatus = final.errorStatus
    }
    return result
  }

  const parsed = parseStudyArtifact(artifact, final.text)
  if (!parsed.ok) {
    return {
      ok: false,
      reason: 'parse',
      message: parsed.message,
      ...(parsed.errors ? { errors: parsed.errors } : {}),
    }
  }

  return { ok: true, artifact: parsed.artifact }
}

/** Why an optional coaching note could not be produced. */
export type AnswerFeedbackResult =
  | { ok: true; feedback: string }
  | {
      ok: false
      reason: 'not-configured' | 'aborted' | 'error'
      message: string
    }

export interface AnswerFeedbackOptions {
  settings: LlmSettings
  roadmap: Roadmap
  question: QuestionCard
  answer: string
  correct: boolean
  signal?: AbortSignal
  scheduler?: FrameScheduler
}

/**
 * Ask the LLM for a short coaching note on a free-text answer.
 *
 * This is an optional second step: the caller keeps its local correct/incorrect
 * result regardless of the outcome here.
 */
export async function generateAnswerFeedback(
  options: AnswerFeedbackOptions,
): Promise<AnswerFeedbackResult> {
  const { settings, roadmap, question, answer, correct, signal, scheduler } = options

  if (!isConfigured(settings)) {
    return {
      ok: false,
      reason: 'not-configured',
      message: 'Add a provider key in AI settings to get feedback.',
    }
  }

  const stream = createChatStream({
    providerId: settings.providerId,
    config: toProviderConfig(settings),
    request: {
      messages: [
        { role: 'system', content: ANSWER_FEEDBACK_SYSTEM_PROMPT },
        {
          role: 'user',
          content: buildAnswerFeedbackPrompt({ roadmap, question, answer, correct }),
        },
      ],
    },
    ...(signal ? { signal } : {}),
    ...(scheduler ? { scheduler } : {}),
  })

  const final = await stream.start()
  if (final.status !== 'done') {
    return final.status === 'stopped'
      ? { ok: false, reason: 'aborted', message: 'Feedback was stopped.' }
      : {
          ok: false,
          reason: 'error',
          message: final.error ?? 'The provider did not return feedback.',
        }
  }

  const feedback = final.text.trim()
  if (!feedback) {
    return { ok: false, reason: 'error', message: 'The provider returned an empty reply.' }
  }
  return { ok: true, feedback }
}
