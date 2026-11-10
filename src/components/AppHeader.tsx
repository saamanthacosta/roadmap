/**
 * Application header — product title on the left, action buttons on the right.
 *
 * The language and theme buttons are placeholders for ROADMAP-18 and ROADMAP-19:
 * passing their callbacks (which those tasks will do) enables them without
 * restructuring the header. Until then they render disabled with an accessible
 * name so screen readers still describe what they are.
 */
export interface AppHeaderProps {
  /** Product name shown on the left. Kept as a prop so i18n can translate it later. */
  title?: string
  /** Opens the AI settings modal. */
  onOpenSettings: () => void
  /** Wires the language button in ROADMAP-18; omitted while it is a placeholder. */
  onLanguage?: () => void
  /** Wires the theme button in ROADMAP-19; omitted while it is a placeholder. */
  onTheme?: () => void
}

const buttonClass =
  'inline-flex h-9 w-9 items-center justify-center rounded-lg text-gray-600 transition hover:bg-white hover:text-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-gray-600'

export default function AppHeader({
  title = 'Study Generator',
  onOpenSettings,
  onLanguage,
  onTheme,
}: AppHeaderProps) {
  return (
    <header className="shrink-0 px-4 pb-2 pt-4 sm:px-6">
      <div className="mx-auto flex w-full max-w-5xl flex-nowrap items-center justify-between gap-2">
        <h1 className="min-w-0 truncate text-lg font-bold sm:text-2xl">{title}</h1>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onLanguage}
            disabled={!onLanguage}
            aria-disabled={!onLanguage}
            aria-label={onLanguage ? 'Change language' : 'Change language (coming soon)'}
            title={onLanguage ? 'Change language' : 'Change language (coming soon)'}
            className={buttonClass}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M3 12h18" />
              <path d="M12 3a15 15 0 0 1 0 18a15 15 0 0 1 0-18" />
            </svg>
          </button>
          <button
            type="button"
            onClick={onTheme}
            disabled={!onTheme}
            aria-disabled={!onTheme}
            aria-label={onTheme ? 'Change theme' : 'Change theme (coming soon)'}
            title={onTheme ? 'Change theme' : 'Change theme (coming soon)'}
            className={buttonClass}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
            >
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
            </svg>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open AI settings"
            title="AI settings"
            className={buttonClass}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
            >
              <circle cx="12" cy="12" r="3.5" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  )
}
