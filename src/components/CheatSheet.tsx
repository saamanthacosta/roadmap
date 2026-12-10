/**
 * Cheat-sheet renderer for the study rail.
 *
 * The artifact is already validated (titled sections, non-empty bullet points),
 * so this component only lays it out: one titled section per block with a
 * bulleted list. Long points wrap inside the rail instead of overflowing it.
 */
import { useI18n } from '../lib/i18n/i18n-context'
import type { CheatSheet as CheatSheetData } from '../lib/study/types'

export interface CheatSheetProps {
  cheatSheet: CheatSheetData
}

export default function CheatSheet({ cheatSheet }: CheatSheetProps) {
  const { t } = useI18n()

  if (cheatSheet.sections.length === 0) {
    return <p data-testid="cheat-sheet-empty" className="px-2 py-4 text-xs text-fg-muted">{t('study.cheatSheet.empty')}</p>
  }

  return (
    <div
      role="group"
      aria-label={t('study.cheatSheet.ariaLabel')}
      data-testid="cheat-sheet"
      className="space-y-3"
    >
      {cheatSheet.sections.map((section, index) => (
        <section
          key={`${section.title}-${index}`}
          data-testid="cheat-sheet-section"
          className="rounded-lg border border-border bg-surface p-3"
        >
          <h4 className="break-words text-sm font-semibold text-fg">{section.title}</h4>
          <ul
            aria-label={section.title}
            className="mt-1.5 list-disc space-y-1 pl-4 text-sm text-fg-body"
          >
            {section.points.map((point, pointIndex) => (
              <li key={`${point}-${pointIndex}`} className="break-words">
                {point}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
