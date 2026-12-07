/**
 * File names for roadmap exports.
 *
 * Pure string logic with no DOM access, so the naming contract can be unit
 * tested under the node test environment. The stem always describes the turn
 * that produced the roadmap: the user prompt, then the roadmap title, then
 * `untitled` — never an empty segment.
 */

/** The two formats a roadmap can be saved as. */
export type RoadmapExportFormat = 'jpeg' | 'pdf'

/** Longest slug kept in a file name; longer prompts truncate at a word boundary. */
export const MAX_FILENAME_SLUG_LENGTH = 60

/** Fallback stem when neither the prompt nor the roadmap title has usable text. */
export const FALLBACK_FILENAME_SLUG = 'untitled'

/**
 * Fold arbitrary text into a lower-case kebab-case file-name segment.
 *
 * Unicode is normalized to NFD so combining marks can be dropped (`Francês` →
 * `frances`), every run of characters outside `[a-z0-9]` collapses to one
 * hyphen, and leading/trailing hyphens are trimmed. A segment longer than
 * `maxLength` is cut at the last hyphen before the limit so the name never ends
 * mid-word; a single word longer than the limit is hard-cut. Returns `''` when
 * nothing usable remains (emoji-only, CJK-only, punctuation-only, empty).
 */
export function slugifyFilename(
  value: string,
  maxLength: number = MAX_FILENAME_SLUG_LENGTH,
): string {
  if (maxLength <= 0) return ''

  const slug = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  if (!slug || slug.length <= maxLength) return slug

  const head = slug.slice(0, maxLength)
  const boundary = head.lastIndexOf('-')
  return boundary > 0 ? head.slice(0, boundary) : head
}

export interface RoadmapExportFilenameInput {
  /** Text of the user turn that produced the roadmap, when known. */
  prompt?: string
  /** Roadmap title, used when the prompt has no slug-able characters. */
  title?: string
  format: RoadmapExportFormat
}

/**
 * Build `roadmap-{slug}.{format}` from the prompt that produced the roadmap.
 *
 * Falls back to the roadmap title and then `untitled`, so the prefix and the
 * extension always survive and the name is never `roadmap-.pdf`.
 */
export function roadmapExportFilename({
  prompt,
  title,
  format,
}: RoadmapExportFilenameInput): string {
  const slug =
    slugifyFilename(prompt ?? '') ||
    slugifyFilename(title ?? '') ||
    FALLBACK_FILENAME_SLUG

  return `roadmap-${slug}.${format}`
}
