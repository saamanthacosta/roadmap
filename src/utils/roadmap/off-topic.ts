/**
 * Off-topic refusal detection.
 *
 * The roadmap prompt asks the model to answer a non-study request with a single
 * line instead of JSON:
 *
 *   OFF_TOPIC: I can only build study roadmaps, not weather forecasts.
 *
 * This module turns that reply into the sentence the notice card shows. It is
 * pure — no React, no I/O — so the phase and finalization tests can cover it.
 *
 * The sentinel is only recognized at the very start of the reply (after
 * leading whitespace). A JSON reply that happens to contain the token inside a
 * string therefore parses as a roadmap, not as a refusal.
 */

/** Sentinel at the start of the reply, tolerant of case and leading blanks. */
const SENTINEL = /^[\s\uFEFF]*off_topic\s*:/i

/** Optional wrapping pairs a model may put around the sentence. */
const WRAPPING_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['"', '"'],
  ["'", "'"],
  ['`', '`'],
  ['“', '”'],
  ['‘', '’'],
]

/** Drop a matching pair of quotes/backticks from around the sentence. */
function stripWrapping(sentence: string): string {
  for (const [open, close] of WRAPPING_PAIRS) {
    if (sentence.length >= 2 && sentence.startsWith(open) && sentence.endsWith(close)) {
      return sentence.slice(open.length, -close.length).trim()
    }
  }
  return sentence
}

/**
 * Read the refusal sentence from a reply.
 *
 * Returns `undefined` when the reply has no sentinel, and the (possibly empty)
 * sentence otherwise. An empty string is a valid refusal — the UI substitutes
 * its fallback copy — so callers must test `!== undefined`, not truthiness.
 */
export function detectOffTopic(text: string): string | undefined {
  const match = SENTINEL.exec(text)
  if (match === null) return undefined

  // The contract asks for one line; use the first non-empty one so a stray
  // newline after the prefix still yields the sentence when there is one.
  const rest = text.slice(match[0].length)
  const line = rest
    .split(/\r?\n/)
    .map((part) => part.trim())
    .find((part) => part.length > 0)

  const sentence = stripWrapping(line ?? '')
  // A sentinel mixed with a JSON payload is malformed: let the roadmap parser
  // report it as an invalid reply instead of showing JSON in the notice card.
  if (sentence.startsWith('{') || sentence.startsWith('[')) return undefined

  return sentence
}
