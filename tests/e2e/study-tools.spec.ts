/**
 * Study tools: generation, persistence, retry/regenerate, practice and export.
 *
 * Each artifact is generated through the same streaming engine as chat, so the
 * mock returns one validated JSON reply per click. Artifacts are asserted via
 * their component testids; copy comes from the dictionaries.
 */
import { CHAT_SESSIONS_STORAGE_KEY } from '@/services/chat/sessions'
import { sampleStudyKit, sampleStudyKitWithProgress } from '@tests/unit/fixtures'
import { en } from './support/copy'
import { expect, test, roadmapSession } from './support/app'

const questionCardsJson = JSON.stringify({
  cards: [
    {
      id: 'generated-question',
      prompt: 'What does the borrow checker prevent?',
      kind: 'input',
      answer: 'data races',
      explanation: 'Aliasing XOR mutability is enforced at compile time.',
    },
  ],
})

const interviewJson = JSON.stringify({
  questions: [
    {
      id: 'generated-interview',
      question: 'Explain ownership in one sentence.',
      answer: 'Each value has exactly one owner at a time.',
      tips: ['Mention drops', 'Mention moves'],
    },
  ],
})

const studyCardsJson = JSON.stringify({
  cards: [
    {
      id: 'generated-card',
      front: 'What is a lifetime?',
      back: 'A scope in which a reference is valid.',
    },
  ],
})

const mindMapJson = JSON.stringify({
  root: {
    id: 'root',
    label: 'Rust',
    children: [{ id: 'generated-map-node', label: 'Ownership', children: [] }],
  },
})

const cheatSheetJson = JSON.stringify({
  sections: [
    {
      title: 'Ownership',
      points: ['One owner per value.', 'Drop frees the value.'],
    },
  ],
})

test.describe('study tools', () => {
  test('generates all five artifacts from validated JSON', async ({ app }) => {
    await app.start({ sessions: [roadmapSession()] })
    await app.openStudyTools()

    app.mock.text(questionCardsJson)
    await app.generateArtifact('question-cards')
    const questions = app.artifactPanel('question-cards')
    await expect(questions.getByTestId('question-card')).toHaveAttribute(
      'data-question-id',
      'generated-question',
    )
    await expect(questions).toContainText('What does the borrow checker prevent?')
    await expect(app.studyTools().getByTestId('study-progress')).toBeVisible()

    app.mock.text(interviewJson)
    await app.generateArtifact('interview-questions')
    const interviews = app.artifactPanel('interview-questions')
    await expect(interviews.getByTestId('interview-question-item')).toHaveAttribute(
      'data-question-id',
      'generated-interview',
    )
    await expect(interviews).toContainText('Explain ownership in one sentence.')

    app.mock.text(studyCardsJson)
    await app.generateArtifact('study-cards')
    const cards = app.artifactPanel('study-cards')
    await expect(cards.getByTestId('study-card-flip-button')).toHaveAttribute(
      'data-card-id',
      'generated-card',
    )

    app.mock.text(mindMapJson)
    await app.generateArtifact('mind-map')
    const mindMap = app.artifactPanel('mind-map')
    await expect(mindMap.getByTestId('mind-map')).toBeVisible()
    await expect(mindMap).toContainText('Ownership')

    app.mock.text(cheatSheetJson)
    await app.generateArtifact('cheat-sheet')
    const cheatSheet = app.artifactPanel('cheat-sheet')
    await expect(cheatSheet.getByTestId('cheat-sheet-section')).toHaveCount(1)
    await expect(cheatSheet).toContainText('One owner per value.')

    expect(app.mock.requests).toHaveLength(5)
  })

  test('downloads the resume PDF including generated material', async ({ app }) => {
    await app.start({
      sessions: [roadmapSession({ studyKit: sampleStudyKit })],
    })
    await app.openStudyTools()

    const download = await app.download(() =>
      app.studyTool('resume-pdf').click(),
    )
    expect(download.suggestedFilename()).toBe('study-plan-learn-rust.pdf')
    expect(await download.path()).not.toBeNull()
    await expect(app.studyTools().getByTestId('study-pdf-success')).toContainText(
      en('study.pdf.success', { filename: 'study-plan-learn-rust.pdf' }),
    )
  })

  test('retries a malformed reply and regenerates only after confirmation', async ({
    app,
  }) => {
    await app.start({ sessions: [roadmapSession()] })
    await app.openStudyTools()

    app.mock.text('This is not JSON at all.')
    await app.generateArtifact('question-cards')
    const panel = app.artifactPanel('question-cards')
    const failure = panel.getByTestId('study-error')
    await expect(failure).toBeVisible()
    await expect(failure).toContainText(
      en('study.error', { tool: en('study.tool.questionCards') }),
    )

    app.mock.text(questionCardsJson)
    await failure.getByTestId('study-retry-button').click()
    await expect(panel.getByTestId('question-card')).toHaveAttribute(
      'data-question-id',
      'generated-question',
    )
    await expect(failure).toHaveCount(0)

    // Cancel keeps the current artifact; confirm replaces it.
    await panel.getByTestId('study-regenerate-button').click()
    const confirm = panel.getByTestId('study-regenerate-confirm-dialog')
    await expect(confirm).toContainText(
      en('study.regenerateConfirm', { tool: en('study.tool.questionCards') }),
    )
    await confirm.getByTestId('study-regenerate-cancel-button').click()
    await expect(confirm).toHaveCount(0)
    await expect(panel).toContainText('What does the borrow checker prevent?')

    const replacement = JSON.stringify({
      cards: [
        {
          id: 'replacement-question',
          prompt: 'Replacement question',
          kind: 'input',
          answer: 'yes',
        },
      ],
    })
    app.mock.text(replacement)
    await panel.getByTestId('study-regenerate-button').click()
    await panel
      .getByTestId('study-regenerate-confirm-dialog')
      .getByTestId('study-regenerate-confirm-button')
      .click()
    await expect(panel.getByTestId('question-card')).toHaveAttribute(
      'data-question-id',
      'replacement-question',
    )
    await expect(panel).toContainText('Replacement question')
  })

  test('progress card summarises each artifact and the review filters weak items', async ({
    app,
  }) => {
    await app.start({
      sessions: [roadmapSession({ studyKit: sampleStudyKitWithProgress })],
    })
    await app.openStudyTools()

    const progress = app.studyTools().getByTestId('study-progress')
    await expect(progress).toBeVisible()
    await expect(
      progress.locator('[data-testid="study-progress-row"][data-artifact="question-cards"]'),
    ).toContainText(
      en('study.progress.questions', { attempted: 1, total: 2 }),
    )
    await expect(
      progress.locator('[data-testid="study-progress-row"][data-artifact="study-cards"]'),
    ).toContainText(en('study.progress.studyCards', { known: 0, review: 1 }))
    await expect(
      progress.locator('[data-testid="study-progress-row"][data-artifact="interview-questions"]'),
    ).toContainText(en('study.progress.interviews', { confident: 0, review: 1 }))

    const reviewButton = progress.getByTestId('study-progress-review-button')
    await expect(reviewButton).toHaveText(en('study.review.action', { count: 3 }))
    await reviewButton.click()

    const review = app.studyTools().getByTestId('study-review')
    await expect(review.getByTestId('study-review-item')).toHaveCount(3)
    await review
      .locator('[data-testid="study-review-item"][data-artifact="question-cards"]')
      .getByTestId('study-review-practice-button')
      .click()

    const panel = app.artifactPanel('question-cards')
    await expect(panel.getByTestId('question-card')).toHaveAttribute(
      'data-question-id',
      'question-borrowing',
    )
    await expect(panel.getByTestId('question-card')).toHaveCount(1)
  })

  test('grades questions locally, rejects blanks and updates the score', async ({ app }) => {
    await app.start({ sessions: [roadmapSession({ studyKit: sampleStudyKit })] })
    await app.openStudyTools()
    await app.generateArtifact('question-cards')

    const panel = app.artifactPanel('question-cards')
    const first = panel.getByTestId('question-card')
    await expect(first).toHaveAttribute('data-question-id', 'question-ownership')

    await panel.getByTestId('question-check-button').click()
    await expect(panel.getByTestId('question-empty-answer-error')).toHaveText(
      en('study.question.emptyAnswer'),
    )

    await panel.getByTestId('question-answer-input').fill('wrong')
    await panel.getByTestId('question-check-button').click()
    const attempt = panel.getByTestId('question-attempt-status')
    await expect(attempt).toContainText(en('study.question.incorrect'))
    await expect(attempt).toContainText(
      en('study.question.correctAnswer', { answer: 'own' }),
    )

    await panel.getByTestId('question-next-button').click()
    await expect(panel.getByTestId('question-card')).toHaveAttribute(
      'data-question-id',
      'question-borrowing',
    )
    await panel.getByTestId('question-choice').first().click()
    await panel.getByTestId('question-check-button').click()
    await expect(panel.getByTestId('question-attempt-status')).toContainText(
      en('study.question.correct'),
    )
    await expect(panel).toContainText(en('study.question.score', { correct: 1 }))
  })

  test('flips study cards and marks one as known', async ({ app }) => {
    await app.start({ sessions: [roadmapSession({ studyKit: sampleStudyKit })] })
    await app.openStudyTools()
    await app.generateArtifact('study-cards')

    const panel = app.artifactPanel('study-cards')
    const card = panel.getByTestId('study-card-flip-button')
    const cardId = await card.getAttribute('data-card-id')
    const front = await card.innerText()

    await card.click()
    const back = await card.innerText()
    expect(back).not.toBe(front)
    await expect(card).toContainText(en('study.cards.back'))

    const known = panel.getByTestId('study-card-known-button')
    await known.click()
    await expect(known).toHaveAttribute('aria-pressed', 'true')

    await expect
      .poll(async () =>
        (
          await app.readJson<{
            sessions: Array<{
              studyKit: { studyCards?: { marks: Record<string, string> } }
            }>
          }>(CHAT_SESSIONS_STORAGE_KEY)
        )?.sessions[0]?.studyKit.studyCards?.marks[cardId ?? ''],
      )
      .toBe('known')
  })

  test('reveals an interview answer and records a confident mark', async ({ app }) => {
    await app.start({ sessions: [roadmapSession({ studyKit: sampleStudyKit })] })
    await app.openStudyTools()
    await app.generateArtifact('interview-questions')

    const panel = app.artifactPanel('interview-questions')
    const item = panel.getByTestId('interview-question-item')
    await item.getByTestId('interview-reveal-button').click()
    await expect(item.getByTestId('interview-answer')).toContainText(
      'It enforces aliasing XOR mutability at compile time.',
    )
    await expect(item.getByTestId('interview-answer')).toContainText('Mention lifetimes')

    const confident = item.getByTestId('interview-confident-button')
    await confident.click()
    await expect(confident).toHaveAttribute('aria-pressed', 'true')
    await expect(
      app
        .studyTools()
        .locator(
          '[data-testid="study-progress-row"][data-artifact="interview-questions"]',
        ),
    ).toContainText(en('study.progress.interviews', { confident: 1, review: 0 }))
  })
})
