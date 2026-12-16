/**
 * Session study-plan PDF.
 *
 * Unlike the roadmap graph export, this is a text PDF: the roadmap and every
 * generated artifact are laid out as paginated text, so the plan is selectable,
 * small and readable offline. Empty artifacts are skipped. The file name is
 * `study-plan-{slug}.pdf`, reusing the roadmap slug rules rather than the
 * roadmap-specific filename helper.
 */
import { jsPDF } from 'jspdf'
import { downloadBlob } from '@/utils/download'
import { FALLBACK_FILENAME_SLUG, slugifyFilename } from '@/utils/roadmap/export-file'
import type { Roadmap } from '@/types/roadmap'
import type { StudyKit } from '@/types/study'

/** Source data for one study-plan PDF. */
export interface StudyPlanSource {
  /** Session title, falling back to the roadmap title inside the document. */
  title?: string
  roadmap?: Roadmap
  kit: StudyKit
}

/** Visual role of one line in the plan. */
export type StudyPlanLineKind = 'title' | 'heading' | 'meta' | 'body' | 'tip'

/** One logical line before PDF text wrapping. */
export interface StudyPlanLine {
  text: string
  kind: StudyPlanLineKind
  /** Nesting depth; each level adds a fixed indent. */
  indent: number
}

/** A4 page geometry in points. */
const PAGE = {
  width: 595.28,
  height: 841.89,
  margin: 48,
  lineHeight: 15,
  indent: 14,
}

const STYLE: Record<StudyPlanLineKind, { size: number; bold: boolean; gap: number }> = {
  title: { size: 20, bold: true, gap: 8 },
  heading: { size: 14, bold: true, gap: 6 },
  meta: { size: 10, bold: false, gap: 2 },
  body: { size: 11, bold: false, gap: 2 },
  tip: { size: 10, bold: false, gap: 1 },
}

/** `study-plan-{slug}.pdf`, falling back to the session title then the topic. */
export function studyPlanFilename(source: { title?: string; topic?: string }): string {
  const slug =
    slugifyFilename(source.title ?? '') ||
    slugifyFilename(source.topic ?? '') ||
    FALLBACK_FILENAME_SLUG
  return `study-plan-${slug}.pdf`
}

function push(
  lines: StudyPlanLine[],
  kind: StudyPlanLineKind,
  text: string | undefined,
  indent = 0,
): void {
  const trimmed = text?.trim()
  if (trimmed) lines.push({ text: trimmed, kind, indent })
}

function roadmapLines(roadmap: Roadmap, lines: StudyPlanLine[]): void {
  push(lines, 'heading', 'Roadmap')
  push(lines, 'meta', `${roadmap.topic} · ${roadmap.nodes.length} steps`)
  push(lines, 'body', roadmap.summary)
  roadmap.nodes.forEach((node, index) => {
    push(lines, 'body', `${index + 1}. ${node.title} — ${node.duration} (${node.difficulty})`)
    push(lines, 'tip', node.summary, 1)
  })
}

function questionCardLines(kit: StudyKit, lines: StudyPlanLine[]): void {
  const cards = kit.questionCards?.cards ?? []
  if (cards.length === 0) return
  push(lines, 'heading', 'Question cards')
  cards.forEach((card, index) => {
    push(lines, 'body', `${index + 1}. ${card.prompt}`)
    if (card.choices && card.choices.length > 0) {
      card.choices.forEach((choice) => push(lines, 'tip', `• ${choice}`, 1))
    }
    push(lines, 'tip', `Answer: ${card.answer}`, 1)
    push(lines, 'tip', card.explanation, 1)
  })
}

function interviewLines(kit: StudyKit, lines: StudyPlanLine[]): void {
  const questions = kit.interviewQuestions?.questions ?? []
  if (questions.length === 0) return
  push(lines, 'heading', 'Interview questions')
  questions.forEach((question, index) => {
    push(lines, 'body', `${index + 1}. ${question.question}`)
    push(lines, 'tip', `Model answer: ${question.answer}`, 1)
    question.tips.forEach((tip) => push(lines, 'tip', `Tip: ${tip}`, 1))
  })
}

function studyCardLines(kit: StudyKit, lines: StudyPlanLine[]): void {
  const cards = kit.studyCards?.cards ?? []
  if (cards.length === 0) return
  push(lines, 'heading', 'Study cards')
  cards.forEach((card, index) => {
    push(lines, 'body', `${index + 1}. ${card.front}`)
    push(lines, 'tip', card.back, 1)
  })
}

function mindMapLines(kit: StudyKit, lines: StudyPlanLine[]): void {
  const root = kit.mindMap?.root
  if (!root) return
  push(lines, 'heading', 'Mind map')
  const walk = (label: string, children: typeof root.children, depth: number): void => {
    push(lines, 'body', label, depth)
    children.forEach((child) => walk(child.label, child.children, depth + 1))
  }
  walk(root.label, root.children, 0)
}

function cheatSheetLines(kit: StudyKit, lines: StudyPlanLine[]): void {
  const sections = kit.cheatSheet?.sections ?? []
  if (sections.length === 0) return
  push(lines, 'heading', 'Cheat sheet')
  sections.forEach((section) => {
    push(lines, 'body', section.title)
    section.points.forEach((point) => push(lines, 'tip', `• ${point}`, 1))
  })
}

/**
 * Flatten a session into the lines the PDF renders.
 *
 * Only non-empty artifacts contribute a heading, so a partially generated kit
 * produces a shorter document instead of empty sections.
 */
export function buildStudyPlanLines(source: StudyPlanSource): StudyPlanLine[] {
  const lines: StudyPlanLine[] = []
  const { roadmap, kit } = source

  push(lines, 'title', source.title || roadmap?.title || 'Study plan')
  if (roadmap) {
    push(lines, 'meta', roadmap.topic)
    push(lines, 'body', roadmap.summary)
  }

  if (roadmap) roadmapLines(roadmap, lines)
  questionCardLines(kit, lines)
  interviewLines(kit, lines)
  studyCardLines(kit, lines)
  mindMapLines(kit, lines)
  cheatSheetLines(kit, lines)

  return lines
}

/**
 * Split logical lines into pages of at most `linesPerPage` lines.
 *
 * The real renderer wraps each logical line first, so this helper is a pure
 * approximation used to prove long content spans multiple pages.
 */
export function paginateStudyPlan(
  lines: StudyPlanLine[],
  linesPerPage: number,
): StudyPlanLine[][] {
  if (linesPerPage <= 0) return [lines]
  const pages: StudyPlanLine[][] = []
  for (let index = 0; index < lines.length; index += linesPerPage) {
    pages.push(lines.slice(index, index + linesPerPage))
  }
  return pages
}

/** Build the PDF blob and its file name; never downloads. */
export async function buildStudyPlanPdf(
  source: StudyPlanSource,
): Promise<{ blob: Blob; filename: string }> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: true,
  })

  const lines = buildStudyPlanLines(source)
  const maxWidth = PAGE.width - PAGE.margin * 2
  let y = PAGE.margin

  const newPage = () => {
    doc.addPage()
    y = PAGE.margin
  }

  for (const line of lines) {
    const style = STYLE[line.kind]
    doc.setFont('helvetica', style.bold ? 'bold' : 'normal')
    doc.setFontSize(style.size)
    const indent = line.indent * PAGE.indent
    const wrapped = doc.splitTextToSize(line.text, maxWidth - indent) as string[]

    for (const text of wrapped) {
      if (y + PAGE.lineHeight > PAGE.height - PAGE.margin) newPage()
      doc.text(text, PAGE.margin + indent, y)
      y += PAGE.lineHeight
    }
    y += style.gap
  }

  const pageCount = doc.getNumberOfPages()
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.text(`${page} / ${pageCount}`, PAGE.width - PAGE.margin, PAGE.height - 24, {
      align: 'right',
    })
  }

  return {
    blob: doc.output('blob'),
    filename: studyPlanFilename({
      title: source.title || source.roadmap?.title,
      topic: source.roadmap?.topic,
    }),
  }
}

/**
 * Build and download the study plan, returning the file name.
 *
 * The caller catches a rejection and shows an alert; nothing is downloaded when
 * the build fails.
 */
export async function exportSessionStudyPdf(source: StudyPlanSource): Promise<string> {
  const { blob, filename } = await buildStudyPlanPdf(source)
  downloadBlob(blob, filename)
  return filename
}
