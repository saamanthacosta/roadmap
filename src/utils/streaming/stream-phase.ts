/**
 * Derive the visible phase of one assistant turn.
 *
 * The provider contract asks for a JSON roadmap, so the raw text must never be
 * rendered while it streams. This pure helper turns the engine state plus the
 * per-turn roadmap result into a small phase the view can render: a thinking
 * state before tokens, drafting while the reply is short, refining once enough
 * text has accumulated, and terminal states that either show the graph, the
 * readable fallback, or a compact stopped/error card.
 *
 * It deliberately contains no React and no timers: the phase is a deterministic
 * function of the accumulated text, so it is monotonic (text only grows) and
 * unit-testable without a browser.
 */
import type { Roadmap } from '@/types/roadmap'
import type { ChatStreamStatus } from '@/services/streaming/chat-stream'

/** Accumulated characters that move the label from drafting to refining. */
export const REFINING_CHARACTER_THRESHOLD = 800

/** Visible phases, from in-flight progress to terminal outcomes. */
export type StreamPhase =
  | 'thinking'
  | 'drafting'
  | 'refining'
  | 'ready'
  | 'off-topic'
  | 'invalid'
  | 'stopped'
  | 'error'

/** Phases rendered by the progress indicator (the graph and text have their own). */
export type StreamProgressPhase = Extract<
  StreamPhase,
  'thinking' | 'drafting' | 'refining' | 'stopped'
>

export interface StreamPhaseInput {
  status: ChatStreamStatus
  /** Accumulated reply text; empty before the first token. */
  text: string
  /** Parsed roadmap, attached only after a successful `done`. */
  roadmap?: Roadmap
  /** Why a settled `done` reply is not a roadmap. */
  roadmapError?: string
  /** Refusal sentence, attached only when the reply starts with `OFF_TOPIC:`. */
  offTopic?: string
}

/** True when a phase is shown by the bubble's progress indicator. */
export function isStreamProgressPhase(phase: StreamPhase): phase is StreamProgressPhase {
  return (
    phase === 'thinking' ||
    phase === 'drafting' ||
    phase === 'refining' ||
    phase === 'stopped'
  )
}

/**
 * Map one turn's engine state to its visible phase.
 *
 * Terminal states win over the text size: a stopped or errored turn keeps its
 * compact presentation no matter how much text arrived first. `done` with an
 * off-topic sentinel is `off-topic`; `done` with a parsed graph is `ready`;
 * `done` without either is `invalid` so the readable text fallback is shown
 * instead of a spinner.
 */
export function deriveStreamPhase({
  status,
  text,
  roadmap,
  offTopic,
}: StreamPhaseInput): StreamPhase {
  if (status === 'error') return 'error'
  if (status === 'stopped') return 'stopped'

  if (status === 'done') {
    // The empty string is a valid refusal, so compare with `undefined`.
    if (offTopic !== undefined) return 'off-topic'
    if (roadmap) return 'ready'
    // A done reply that did not produce a graph (parse failure included) shows
    // its readable text rather than a progress state.
    return 'invalid'
  }

  // `idle` and `streaming` are both in-flight from the view's perspective.
  if (text.trim().length === 0) return 'thinking'
  return text.length >= REFINING_CHARACTER_THRESHOLD ? 'refining' : 'drafting'
}
