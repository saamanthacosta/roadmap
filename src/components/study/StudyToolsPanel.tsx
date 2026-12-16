/**
 * Per-session study-tools rail.
 *
 * The rail is a fixed third column on wide screens and the same body opens as a
 * right-side native `<dialog>` drawer below `lg` (backdrop, Escape, focus trap
 * and focus restoration come from `showModal()`, matching `ChatSidebar`).
 *
 * The six actions are session-level: five generate an artifact from the latest
 * settled roadmap and persist it on the session, while Resume PDF is an action
 * that exports the roadmap plus every generated artifact. A progress card above
 * the list summarises the kit and opens a weak-spot review that routes back into
 * the same artifact views, filtered to the ids that need practice. Generation is
 * guarded synchronously against duplicate runs, and a reply that settles after a
 * session switch is written to the session that started it (the update callback
 * is captured at start), never to the newly selected session.
 */
import { useEffect, useRef, useState } from 'react'
import type { ChatSession } from '@/services/chat/sessions'
import { useI18n } from '@/i18n/i18n-context'
import type { MessageKey } from '@/i18n/dictionaries/en-US'
import type { Roadmap } from '@/types/roadmap'
import type { LlmSettings } from '@/services/settings/llm-settings'
import { exportSessionStudyPdf } from '@/services/study/export-session-pdf'
import { generateStudyArtifact } from '@/services/study/generate'
import { studyKitPatchFromArtifact } from '@/utils/study/parse-study'
import { weakSpotCount, weakSpots } from '@/utils/study/progress'
import {
  STUDY_TOOL_IDS,
  type StudyArtifactId,
  type StudyKit,
  type StudyToolId,
} from '@/types/study'
import CheatSheet from './CheatSheet'
import InterviewQuestions from './InterviewQuestions'
import MindMap from './MindMap'
import QuestionCards from './QuestionCards'
import StudyCards from './StudyCards'
import StudyProgressCard from './StudyProgressCard'
import {
  BaseButton,
  BaseDialog,
  BaseIconButton,
  BaseNotice,
  BaseTypography,
} from '@/components/ui'

export interface StudyToolsPanelProps {
  session: ChatSession
  settings: LlmSettings
  isConfigured: boolean
  /** Latest settled roadmap in the session, if any. */
  roadmap?: Roadmap
  onUpdateStudyKit: (patch: Partial<StudyKit>) => void
  onOpenSettings: () => void
  storageAvailable: boolean
  /** Drawer visibility below `lg`. */
  open: boolean
  onClose: () => void
}

const TOOL_LABELS: Record<StudyToolId, MessageKey> = {
  'question-cards': 'study.tool.questionCards',
  'interview-questions': 'study.tool.interviewQuestions',
  'resume-pdf': 'study.tool.resumePdf',
  'study-cards': 'study.tool.studyCards',
  'mind-map': 'study.tool.mindMap',
  'cheat-sheet': 'study.tool.cheatSheet',
}

const ARTIFACT_LABELS: Record<StudyArtifactId, MessageKey> = {
  'question-cards': 'study.tool.questionCards',
  'interview-questions': 'study.tool.interviewQuestions',
  'study-cards': 'study.tool.studyCards',
  'mind-map': 'study.tool.mindMap',
  'cheat-sheet': 'study.tool.cheatSheet',
}

function hasArtifact(kit: StudyKit, id: StudyArtifactId): boolean {
  switch (id) {
    case 'question-cards':
      return Boolean(kit.questionCards && kit.questionCards.cards.length > 0)
    case 'interview-questions':
      return Boolean(kit.interviewQuestions && kit.interviewQuestions.questions.length > 0)
    case 'study-cards':
      return Boolean(kit.studyCards && kit.studyCards.cards.length > 0)
    case 'mind-map':
      return Boolean(kit.mindMap)
    case 'cheat-sheet':
      return Boolean(kit.cheatSheet && kit.cheatSheet.sections.length > 0)
  }
}

type PdfState = 'idle' | 'exporting' | 'error'

/** Artifacts that can contribute weak items to the review queue. */
type WeakArtifactId = 'question-cards' | 'interview-questions' | 'study-cards'

/** A practice subset opened from the review queue. */
interface PracticeFilter {
  artifact: StudyArtifactId
  ids: string[]
}

export default function StudyToolsPanel({
  session,
  settings,
  isConfigured,
  roadmap,
  onUpdateStudyKit,
  onOpenSettings,
  storageAvailable,
  open,
  onClose,
}: StudyToolsPanelProps) {
  const { t } = useI18n()

  const [view, setView] = useState<StudyToolId | 'review' | null>(null)
  const [practiceFilter, setPracticeFilter] = useState<PracticeFilter | null>(null)
  const [busy, setBusy] = useState<StudyArtifactId | null>(null)
  const busyRef = useRef(false)
  const runIdRef = useRef(0)
  const [error, setError] = useState<{ tool: StudyArtifactId; message: string } | null>(null)
  const [confirming, setConfirming] = useState<StudyArtifactId | null>(null)
  const [pdfState, setPdfState] = useState<PdfState>('idle')
  const [pdfName, setPdfName] = useState<string | null>(null)

  // A session switch supersedes any in-flight run and clears the rail's
  // transient state. The superseded run still writes its artifact to the
  // session that started it through the captured update callback.
  useEffect(() => {
    runIdRef.current += 1
    busyRef.current = false
    setView(null)
    setPracticeFilter(null)
    setBusy(null)
    setError(null)
    setConfirming(null)
    setPdfState('idle')
    setPdfName(null)
  }, [session.id])

  const runGeneration = async (artifact: StudyArtifactId) => {
    if (!roadmap || !isConfigured || busyRef.current) return
    busyRef.current = true
    const runId = runIdRef.current + 1
    runIdRef.current = runId
    setBusy(artifact)
    setError(null)
    setConfirming(null)
    setPracticeFilter(null)

    const update = onUpdateStudyKit
    const result = await generateStudyArtifact({
      artifact,
      settings,
      roadmap,
      transcript: session.messages,
    })

    // Always settle onto the session that started the run.
    if (result.ok) update(studyKitPatchFromArtifact(result.artifact))

    if (runId !== runIdRef.current) return
    busyRef.current = false
    setBusy(null)
    if (result.ok) {
      setView(artifact)
    } else {
      setError({ tool: artifact, message: result.message })
    }
  }

  const runPdf = async () => {
    if (!roadmap || pdfState === 'exporting') return
    const runId = runIdRef.current
    setPdfState('exporting')
    setPdfName(null)
    try {
      const filename = await exportSessionStudyPdf({
        title: session.title || roadmap.title,
        roadmap,
        kit: session.studyKit,
      })
      if (runId !== runIdRef.current) return
      setPdfName(filename)
      setPdfState('idle')
    } catch {
      if (runId !== runIdRef.current) return
      setPdfState('error')
    }
  }

  const selectTool = (tool: StudyToolId) => {
    if (tool === 'resume-pdf') {
      void runPdf()
      return
    }
    setView(tool)
    setPracticeFilter(null)
    setError(null)
    if (!hasArtifact(session.studyKit, tool) && roadmap && isConfigured) {
      void runGeneration(tool)
    }
  }

  const practiceWeak = (artifact: StudyArtifactId, ids: string[]) => {
    setView(artifact)
    setPracticeFilter({ artifact, ids })
    setConfirming(null)
    setError(null)
  }

  const renderError = (tool: StudyArtifactId) => (
    <BaseNotice
      variant="error"
      size="xs"
      role="alert"
      data-testid="study-error"
      data-tool={tool}
    >
      <BaseTypography as="p" variant="plain" className="font-semibold text-status-danger">
        {t('study.error', { tool: t(ARTIFACT_LABELS[tool]) })}
      </BaseTypography>
      {error?.tool === tool && (
        <p className="mt-1 break-words text-fg-body">{error.message}</p>
      )}
      <BaseButton
        type="button"
        variant="secondary"
        size="xs"
        data-testid="study-retry-button"
        data-tool={tool}
        onClick={() => void runGeneration(tool)}
        disabled={!roadmap || !isConfigured || busy !== null}
        className="mt-2 font-medium text-fg"
      >
        {t('study.retry')}
      </BaseButton>
    </BaseNotice>
  )

  const weakIdsFor = (tool: StudyArtifactId): string[] | undefined =>
    practiceFilter?.artifact === tool ? practiceFilter.ids : undefined

  const renderStoredArtifact = (tool: StudyArtifactId) => {
    switch (tool) {
      case 'question-cards':
        return session.studyKit.questionCards ? (
          <QuestionCards
            set={session.studyKit.questionCards}
            onUpdate={(next) => onUpdateStudyKit({ questionCards: next })}
            settings={settings}
            roadmap={roadmap as Roadmap}
            isConfigured={isConfigured}
            onOpenSettings={onOpenSettings}
            weakIds={weakIdsFor('question-cards')}
          />
        ) : null
      case 'interview-questions':
        return session.studyKit.interviewQuestions ? (
          <InterviewQuestions
            set={session.studyKit.interviewQuestions}
            onUpdate={(next) => onUpdateStudyKit({ interviewQuestions: next })}
            weakIds={weakIdsFor('interview-questions')}
          />
        ) : null
      case 'study-cards':
        return session.studyKit.studyCards ? (
          <StudyCards
            set={session.studyKit.studyCards}
            onUpdate={(next) => onUpdateStudyKit({ studyCards: next })}
            weakIds={weakIdsFor('study-cards')}
          />
        ) : null
      case 'mind-map':
        return session.studyKit.mindMap ? (
          <MindMap mindMap={session.studyKit.mindMap} />
        ) : null
      case 'cheat-sheet':
        return session.studyKit.cheatSheet ? (
          <CheatSheet cheatSheet={session.studyKit.cheatSheet} />
        ) : null
    }
  }

  const renderArtifact = (tool: StudyArtifactId) => {
    if (busy === tool) {
      return (
        <BaseTypography as="p" variant="caption" role="status" data-testid="study-busy">
          {t('study.generating')}
        </BaseTypography>
      )
    }

    const stored = renderStoredArtifact(tool)
    const failure = error?.tool === tool ? renderError(tool) : null

    // A failed regenerate must not hide the previously stored artifact: show
    // the error above it so the learner keeps the last good result.
    if (failure && stored) {
      return (
        <div className="space-y-2">
          {failure}
          {stored}
        </div>
      )
    }

    return failure ?? stored
  }

  const renderBody = (showClose: boolean) => {
    const artifactView =
      view && view !== 'resume-pdf' && view !== 'review' ? view : null

    const spots = weakSpots(session.studyKit)
    const weakCount = weakSpotCount(spots)
    const reviewGroups: Array<{ tool: WeakArtifactId; ids: string[] }> = [
      { tool: 'question-cards', ids: spots.questionCards },
      { tool: 'interview-questions', ids: spots.interviewQuestions },
      { tool: 'study-cards', ids: spots.studyCards },
    ]

    const weakItemLabel = (tool: WeakArtifactId, id: string): string => {
      switch (tool) {
        case 'question-cards':
          return (
            session.studyKit.questionCards?.cards.find((card) => card.id === id)
              ?.prompt ?? id
          )
        case 'interview-questions':
          return (
            session.studyKit.interviewQuestions?.questions.find(
              (question) => question.id === id,
            )?.question ?? id
          )
        case 'study-cards':
          return (
            session.studyKit.studyCards?.cards.find((card) => card.id === id)
              ?.front ?? id
          )
      }
    }

    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border p-3">
          <BaseTypography as="h2" variant="titleSm">
            {t('study.title')}
          </BaseTypography>
          {showClose && (
            <BaseIconButton
              type="button"
              variant="ghost"
              size="sm"
              data-testid="study-close-button"
              onClick={onClose}
              aria-label={t('study.close')}
              title={t('study.close')}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-4 w-4"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </BaseIconButton>
          )}
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3">
          {!roadmap && (
            <BaseNotice
              as="p"
              variant="warning"
              size="xs"
              bordered={false}
              role="status"
              data-testid="study-empty-roadmap"
            >
              {t('study.noRoadmap')}
            </BaseNotice>
          )}
          {roadmap && !isConfigured && (
            <BaseNotice
              as="p"
              variant="warning"
              size="xs"
              bordered={false}
              role="status"
              data-testid="study-not-configured"
            >
              {t('study.notConfigured')}{' '}
              <BaseButton
                type="button"
                variant="unstyled"
                size="none"
                data-testid="study-settings-button"
                onClick={onOpenSettings}
                className="touch-target inline-flex items-center font-medium underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-status-warning"
              >
                {t('study.openSettings')}
              </BaseButton>
            </BaseNotice>
          )}
          {!storageAvailable && (
            <BaseNotice
              as="p"
              variant="warning"
              size="xs"
              bordered={false}
              role="status"
              data-testid="study-storage-warning"
            >
              {t('study.storageWarning')}
            </BaseNotice>
          )}

          <StudyProgressCard
            kit={session.studyKit}
            hasRoadmap={Boolean(roadmap)}
            onReview={() => {
              setView('review')
              setPracticeFilter(null)
              setConfirming(null)
              setError(null)
            }}
          />

          <ul aria-label={t('study.title')} data-testid="study-tool-list" className="space-y-1">
            {STUDY_TOOL_IDS.map((tool) => {
              const isPdf = tool === 'resume-pdf'
              const artifact = !isPdf && hasArtifact(session.studyKit, tool)
              const disabled = isPdf
                ? !roadmap || pdfState === 'exporting'
                : !roadmap || (!artifact && !isConfigured)
              const generating = !isPdf && busy === tool

              return (
                <li key={tool}>
                  <BaseButton
                    type="button"
                    variant={view === tool ? 'accent-soft' : 'secondary'}
                    size="lg"
                    data-testid="study-tool-button"
                    data-tool={tool}
                    aria-pressed={view === tool}
                    disabled={disabled}
                    onClick={() => selectTool(tool)}
                    className={`w-full !justify-between text-left ${
                      view === tool ? '' : '!text-fg'
                    }`}
                  >
                    <span className="min-w-0 truncate">{t(TOOL_LABELS[tool])}</span>
                    <span className="shrink-0 text-xs text-fg-muted">
                      {generating
                        ? t('study.generating')
                        : isPdf
                          ? pdfState === 'exporting'
                            ? t('study.pdf.exporting')
                            : 'PDF'
                          : artifact
                            ? t('study.regenerate')
                            : t('study.generate')}
                    </span>
                  </BaseButton>
                </li>
              )
            })}
          </ul>

          {pdfName && (
            <BaseTypography
              as="p"
              variant="plain"
              role="status"
              data-testid="study-pdf-success"
              className="break-words text-xs text-status-success"
            >
              {t('study.pdf.success', { filename: pdfName })}
            </BaseTypography>
          )}
          {pdfState === 'error' && (
            <BaseTypography
              as="p"
              variant="plain"
              role="alert"
              data-testid="study-pdf-error"
              className="text-xs text-status-danger"
            >
              {t('study.pdf.failed')}
            </BaseTypography>
          )}

          {view === 'review' && (
            <section
              aria-label={t('study.review.title')}
              data-testid="study-review"
              className="space-y-2 border-t border-border pt-3"
            >
              <BaseTypography as="h3" variant="overline">
                {t('study.review.title')}
              </BaseTypography>

              {weakCount === 0 ? (
                <BaseTypography
                  as="p"
                  variant="caption"
                  role="status"
                  data-testid="study-review-empty"
                >
                  {t('study.review.nothingDue')}
                </BaseTypography>
              ) : (
                <div className="space-y-2">
                  {reviewGroups.map(({ tool, ids }) =>
                    ids.length === 0 ? null : (
                      <div
                        key={tool}
                        data-testid="study-review-item"
                        data-artifact={tool}
                        className="rounded-md border border-border bg-surface p-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="min-w-0 truncate font-semibold text-fg">
                            {t(ARTIFACT_LABELS[tool])}
                          </p>
                          <span className="shrink-0 text-fg-muted">{ids.length}</span>
                        </div>
                        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-fg-body">
                          {ids.map((id) => (
                            <li key={id} className="break-words">
                              {weakItemLabel(tool, id)}
                            </li>
                          ))}
                        </ul>
                        <BaseButton
                          type="button"
                          variant="secondary"
                          size="xs"
                          data-testid="study-review-practice-button"
                          data-artifact={tool}
                          onClick={() => practiceWeak(tool, ids)}
                          className="mt-2 text-fg"
                        >
                          {t('study.review.practice')}
                        </BaseButton>
                      </div>
                    ),
                  )}
                </div>
              )}
            </section>
          )}

          {artifactView && (
            <section
              data-testid="study-artifact-panel"
              data-tool={artifactView}
              className="space-y-2 border-t border-border pt-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <BaseTypography as="h3" variant="overline" className="min-w-0 break-words">
                  {t(ARTIFACT_LABELS[artifactView])}
                </BaseTypography>
                {hasArtifact(session.studyKit, artifactView) && (
                  <BaseButton
                    type="button"
                    variant="secondary"
                    size="xs"
                    data-testid="study-regenerate-button"
                    onClick={() => setConfirming(artifactView)}
                    disabled={busy !== null}
                    className="text-fg"
                  >
                    {t('study.regenerate')}
                  </BaseButton>
                )}
              </div>

              {confirming === artifactView && (
                <div
                  role="alertdialog"
                  data-testid="study-regenerate-confirm-dialog"
                  aria-label={t('study.regenerateConfirm', {
                    tool: t(ARTIFACT_LABELS[artifactView]),
                  })}
                  className="min-w-0 break-words rounded-md border border-border bg-surface p-2 text-xs"
                >
                  <p className="break-words font-medium text-fg">
                    {t('study.regenerateConfirm', {
                      tool: t(ARTIFACT_LABELS[artifactView]),
                    })}
                  </p>
                  <p className="mt-1 break-words text-fg-muted">{t('study.regenerateBody')}</p>
                  <div className="mt-2 flex flex-wrap justify-end gap-1">
                    <BaseButton
                      type="button"
                      variant="ghost"
                      size="xs"
                      data-testid="study-regenerate-cancel-button"
                      onClick={() => setConfirming(null)}
                    >
                      {t('study.cancel')}
                    </BaseButton>
                    <BaseButton
                      type="button"
                      variant="primary"
                      size="xs"
                      data-testid="study-regenerate-confirm-button"
                      onClick={() => void runGeneration(artifactView)}
                    >
                      {t('study.confirmRegenerate')}
                    </BaseButton>
                  </div>
                </div>
              )}

              {confirming !== artifactView &&
                (renderArtifact(artifactView) ?? (
                  <BaseTypography
                    as="p"
                    variant="caption"
                    data-testid="study-no-artifact"
                  >
                    {t('study.noArtifact')}
                  </BaseTypography>
                ))}
            </section>
          )}
        </div>
      </div>
    )
  }

  return (
    <>
      <aside
        data-testid="study-rail"
        className="hidden w-80 shrink-0 flex-col border-l border-border bg-surface-raised lg:flex"
      >
        {renderBody(false)}
      </aside>

      <BaseDialog
        open={open}
        onClose={onClose}
        side="right"
        drawerBelow="lg"
        data-testid="study-drawer"
        aria-label={t('study.title')}
        className="lg:hidden"
        bodyClassName="min-h-0 flex-1 overflow-hidden"
      >
        {renderBody(true)}
      </BaseDialog>
    </>
  )
}
