/**
 * EN-US dictionary — the source of truth for every message key.
 *
 * Keys are flat, dot-prefixed paths grouped by surface so a component can find
 * its copy at a glance and `pt-BR.ts` can be checked for parity with a single
 * `Record<MessageKey, string>` annotation. `{name}` placeholders are filled by
 * `translate()`; `roadmap.steps` / `roadmap.parsed` are plural bases resolved
 * through their `.one` / `.other` variants.
 */
export const enUS = {
  'app.title': 'Study Generator',

  'header.changeLanguage': 'Change language',
  'header.languageTrigger': 'Change language — current: {language}',
  'header.languageMenu': 'Select language',
  'header.theme': 'Change theme',
  'header.themeTrigger': 'Change theme — current: {theme}',
  'header.themeMenu': 'Select theme',
  'header.openSettings': 'Open AI settings',
  'header.settingsTooltip': 'AI settings',

  'locale.en-US': 'English (United States)',
  'locale.pt-BR': 'Português (Brasil)',

  'theme.system': 'System',
  'theme.light': 'Light',
  'theme.dark': 'Dark',

  'empty.heading': 'Describe what you want to learn.',
  'empty.hint': 'Pick an example to start, then send it when you are ready.',

  'examples.rust': 'Learn Rust',
  'examples.aws': 'Pass AWS SAA',
  'examples.kubernetes': 'Understand Kubernetes',
  'examples.ielts': 'Study for IELTS',

  'chat.you': 'You',
  'chat.thinking': 'Thinking…',
  'chat.drafting': 'Drafting your roadmap…',
  'chat.refining': 'Refining…',
  'chat.stopped': 'Stopped before the roadmap was ready.',
  'chat.error': 'The reply failed before the roadmap was ready.',
  'chat.viewRawReply': 'View raw reply',

  'composer.ariaLabel': 'Ask about your study topic',
  'composer.placeholder': 'Ask about your study topic...',
  'composer.send': 'Send',
  'composer.stop': 'Stop',
  'composer.unconfiguredPrefix': 'Add your {provider} API key or proxy token in',
  'composer.unconfiguredSettings': 'settings',
  'composer.unconfiguredSuffix': 'to enable Send.',

  'status.waiting': 'Waiting for {provider}…',
  'status.streaming': 'Streaming…',
  'status.stopped': 'Stopped — partial reply kept.',

  'roadmap.steps.one': '{count} step',
  'roadmap.steps.other': '{count} steps',
  'roadmap.parsed.one': 'Roadmap parsed: {count} step',
  'roadmap.parsed.other': 'Roadmap parsed: {count} steps',
  'roadmap.invalid': "Reply isn't a valid roadmap — showing as text.",
  'roadmap.selectStep': 'select a step for details',
  'roadmap.edgeTooltip': '{from} → {to}',
  'roadmap.edgeAriaLabel': 'Prerequisite: {from} to {to}',
  'roadmap.edgesLabel': 'Prerequisite arrows',
  'roadmap.exportJpeg': 'Export JPEG',
  'roadmap.exportPdf': 'Export PDF',
  'roadmap.exporting': 'Exporting…',
  'roadmap.exportSuccess': 'Downloaded {filename}',
  'roadmap.exportFailed': 'Could not export this roadmap. Try again.',

  'difficulty.beginner': 'beginner',
  'difficulty.intermediate': 'intermediate',
  'difficulty.advanced': 'advanced',

  'settings.title': 'AI settings',
  'settings.close': 'Close settings',
  'settings.provider': 'Provider',
  'settings.apiKey': 'API key or proxy token',
  'settings.apiKeyPlaceholder': 'Paste your API key or proxy token',
  'settings.proxyTokenPlaceholder': 'Proxy token (optional for direct local endpoints)',
  'settings.clearKey': 'Clear key',
  'settings.model': 'Model',
  'settings.baseUrl': 'Base URL',
  'settings.baseUrlHelperPrefix':
    'Defaults to {baseUrl}. To use the proxy, paste the function URL plus the provider prefix — ',
  'settings.baseUrlHelperOr': ' or ',
  'settings.baseUrlHelperSuffix': ' — and paste the proxy token in the field above.',
  'settings.storageNote':
    'Saved keys live in this browser only — they are stored in localStorage and sent only to the Base URL above. With the proxy, that URL is yours and the provider key stays on the server.',
  'settings.save': 'Save',
  'settings.unsaved': 'Unsaved changes',
  'settings.saved': 'Saved',
  'settings.saveFailed': 'Save failed',
  'settings.storageBlocked':
    "Settings won't persist in this browser — storage is blocked or full. Your changes still apply to this tab for now.",
  'settings.externalUpdateDirty':
    'Settings changed in another tab. Your unsaved edits were kept — save to overwrite them, or close and reopen settings to use the new values.',
  'settings.externalUpdate': 'Settings were updated from another tab.',
  'settings.dismiss': 'Dismiss',

  'dialog.close': 'Close details',
  'dialog.resources': 'Resources',
  'dialog.none': 'None',
  'dialog.prerequisites': 'Prerequisites',
  'dialog.noPrerequisites': 'None — this is a starting step.',

  'errors.auth': 'Authentication failed — check your API key.',
  'errors.rate_limit': 'Rate limited by the provider — wait a moment and try again.',
  'errors.network': 'Network error — check your connection and try again.',
  'errors.bad_request': 'The request was rejected — check your provider settings.',
  'errors.provider': 'The provider returned an error — please try again.',
  'errors.generic': 'Something went wrong while streaming the response — please try again.',
} as const

/** Every message key the app knows about. */
export type MessageKey = keyof typeof enUS
