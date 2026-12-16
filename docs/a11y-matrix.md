# Accessibility scan matrix

Every row below is scanned with the WCAG A/AA tags in
[`a11y.md`](./a11y.md). The unit lane renders the component in jsdom (default
appearance unless noted); the browser lane repeats each row in four
appearances — light/dark × `en-US`/`pt-BR` — in both Playwright projects
(`desktop-chromium`, `mobile-chromium`).

## Unit lane (`pnpm test:a11y:unit`)

18 suites, 45 scans.

| Suite | Rows |
|---|---|
| `App.test.tsx` | `app/empty-state`, `app/streaming`, `app/composer-unconfigured`, `app/settings-open` |
| `AppHeader.test.tsx` | `header/default`, `header/language-menu-open`, `header/theme-menu-open`, `header/dark` |
| `ChatSidebar.test.tsx` | `sidebar/list`, `sidebar/session-menu`, `sidebar/rename`, `sidebar/delete-confirm`, `sidebar/empty` |
| `SettingsModal.test.tsx` | `settings/modal-open` |
| `SettingsPanel.test.tsx` | `settings/masked-key`, `settings/unsaved-dirty`, `settings/api-key-input`, `settings/storage-notice` |
| `StepSizeControl.test.tsx` | `composer/step-size` |
| `StreamingStatus.test.tsx` | `streaming/thinking` |
| `TurnNotice.test.tsx` | `chat/turn-error` |
| `RoadmapGraph.test.tsx` | `roadmap/graph`, `roadmap/node-dialog-details`, `roadmap/edge-tooltip` |
| `RoadmapNodeDialog.test.tsx` | `node-dialog/details`, `node-dialog/chat-tab` |
| `RoadmapNodeChat.test.tsx` | `node-chat/default`, `node-chat/streaming`, `node-chat/unconfigured` |
| `StudyToolsPanel.test.tsx` | `study/rail`, `study/question-cards-artifact`, `study/review-queue`, `study/no-roadmap` |
| `QuestionCards.test.tsx` | `study/question-cards`, `study/question-validation-error`, `study/question-answer-revealed` |
| `InterviewQuestions.test.tsx` | `study/interview-questions`, `study/interview-answer`, `study/interview-empty` |
| `StudyCards.test.tsx` | `study/study-cards-front`, `study/study-cards-back` |
| `MindMap.test.tsx` | `study/mind-map` |
| `CheatSheet.test.tsx` | `study/cheat-sheet`, `study/cheat-sheet-empty` |
| `StudyProgressCard.test.tsx` | `study/progress` |

## Browser lane (`tests/e2e/a11y.spec.ts`)

Each row is scanned 4× per project (8× total). Rows marked *phone* only run in
`mobile-chromium`.

| Spec test | Row | State scanned |
|---|---|---|
| empty chat and composer | `app/empty-state` | First run with no sessions |
| composer unconfigured notice | `app/composer-unconfigured` | Composer without an API key |
| header language and theme menus open | `header/language-menu-open` | Language listbox open (scan scoped to `<header>`) |
| | `header/theme-menu-open` | Theme listbox open (scan scoped to `<header>`) |
| sidebar list, session menu, rename and delete confirmation | `sidebar/list` | Sessions list |
| | `sidebar/session-menu` | Session actions menu open |
| | `sidebar/rename` | Inline rename input |
| | `sidebar/delete-confirm` | Destructive confirmation |
| settings masked key and editable key | `settings/masked-key` | Stored key, masked |
| | `settings/api-key-input` | Editable key field |
| settings storage notice and validation error | `settings/storage-notice` | Storage availability notice |
| | `settings/validation-error` | Invalid submit, `aria-invalid` + error text |
| roadmap graph, edge tooltip and node dialog | `roadmap/graph` | Roadmap canvas with sessions |
| | `roadmap/edge-tooltip` | Keyboard-focused edge tooltip (contrast asserted explicitly) |
| | `roadmap/node-dialog-details` | Node dialog, details tab |
| | `roadmap/node-dialog-chat-tab` | Node dialog, chat tab (phone) |
| study rail, five artifacts and review queue | `study/rail` | Study tools with progress |
| | `study/artifact-question-cards` | Generated question cards |
| | `study/artifact-interview-questions` | Generated interview questions |
| | `study/artifact-study-cards` | Generated study cards |
| | `study/artifact-mind-map` | Generated mind map |
| | `study/artifact-cheat-sheet` | Generated cheat sheet |
| | `study/review-queue` | Review queue opened from progress |
| streaming and transport error states | `chat/streaming` | Mid-stream assistant turn |
| | `chat/transport-error` | Failed turn notice |
| storage-blocked notices across surfaces | `errors/storage-blocked-sidebar` | Sidebar warning while writes are blocked |
| | `errors/storage-blocked-settings` | Settings notice while writes are blocked |
| study tools without a roadmap or while unconfigured | `study/no-roadmap` | Empty study panel |

## Keyboard rows (`tests/e2e/a11y-keyboard.spec.ts`)

| Test | Coverage |
|---|---|
| header listboxes | Enter/Space to open, arrows, Home/End, Space commits, Escape restores focus |
| session menu | Arrow/Home/End, Escape closes and returns focus |
| node-dialog tabs | Roving `tabindex`, Arrow/Home/End, Escape closes to the node (phone) |
| modal dialogs | Settings dialog never lets focus reach page content while tabbing forward or backward |
| tab order | Header controls then composer, at both breakpoints |
| focus indicator | Send button paints an outline or ring when focused |

## Report artifacts

Every scan writes `test-results/a11y/<lane>__<project>__<row>__<theme>__<locale>.json`
(gitignored). A green matrix means 45 unit records and 8 browser records per row.
Playwright's own failure artifacts live in `test-results/playwright/`, so the
unit records written first by `pnpm test:a11y` are still on disk after the
browser half finishes.
