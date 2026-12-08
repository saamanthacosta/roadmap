/**
 * EN-US dictionary — the source of truth for every message key.
 *
 * Keys are flat, dot-prefixed paths grouped by surface so a component can find
 * its copy at a glance and `pt-BR.ts` can be checked for parity with a single
 * `Record<MessageKey, string>` annotation. `{name}` placeholders are filled by
 * `translate()`; `roadmap.steps` is a plural base resolved through its
 * `.one` / `.other` variants.
 */
export const enUS = {
  'app.title': 'Roadmap',

  'header.changeLanguage': 'Change language',
  'header.languageTrigger': 'Change language — current: {language}',
  'header.languageMenu': 'Select language',
  'header.theme': 'Change theme',
  'header.themeTrigger': 'Change theme — current: {theme}',
  'header.themeMenu': 'Select theme',
  'header.openSettings': 'Open AI settings',
  'header.settingsTooltip': 'AI settings',

  'sidebar.open': 'Open roadmap list',
  'sidebar.newChat': 'New roadmap',
  'sidebar.sessionsLabel': 'Roadmaps',
  'sidebar.untitled': 'New roadmap',
  'sidebar.rename': 'Rename',
  'sidebar.renameLabel': 'Rename roadmap',
  'sidebar.delete': 'Delete',
  'sidebar.deleteConfirmTitle': 'Delete this roadmap?',
  'sidebar.deleteConfirmBody': 'This will permanently remove "{title}".',
  'sidebar.cancel': 'Cancel',
  'sidebar.sessionMenu': 'Roadmap options',
  'sidebar.empty': 'No roadmaps yet. Start a new one.',
  'sidebar.persistenceWarning':
    "Roadmaps won't be saved in this browser — storage is blocked or full. They last only until you reload.",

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
  'chat.viewRawReply': 'View raw reply',
  'chat.errorTitle': 'Could not reach the provider',
  'chat.errorHint.missingKey':
    'This provider needs an API key. Add it in AI settings to continue.',
  'chat.errorHint.auth':
    'The provider rejected your credentials. Check the API key or proxy token.',
  'chat.errorHint.model':
    'The model name was not accepted. Check the Model field in AI settings.',
  'chat.errorHint.baseUrl':
    'The Base URL looks wrong. Check that it points at the provider and ends in /v1 when required.',
  'chat.errorHint.network':
    'The endpoint could not be reached. Check your connection, the server, and CORS.',
  'chat.errorHint.timeout': 'The provider took too long to respond. Try again in a moment.',
  'chat.errorHint.rateLimit':
    'The provider rate-limited the request. Wait a moment and try again.',
  'chat.errorHint.provider':
    'The provider failed to complete the request. Try again shortly.',
  'chat.errorHint.generic':
    'Check both the Model and Base URL in AI settings, then try again.',
  'chat.errorStatus': 'HTTP {status}',
  'chat.errorDetailSummary': 'Provider detail',
  'chat.openSettings': 'Open AI settings',
  'chat.warningTitle': 'This reply is not a valid roadmap',
  'chat.warningHint': 'Showing the reply as text. Send again to retry.',
  'chat.offTopicTitle': 'I can only help with study roadmaps',
  'chat.offTopicHint':
    'Describe a topic you want to learn — for example "Learn Rust" or "Prepare for IELTS".',
  'chat.offTopicFallback': 'I can only build study roadmaps, not answer that request.',

  'composer.ariaLabel': 'Ask about your study topic',
  'composer.placeholder': 'Ask about your study topic...',
  'composer.send': 'Send',
  'composer.stop': 'Stop',
  'composer.stepSize': 'Approximate steps',
  'composer.stepSizeAria': 'Approximate steps — current: {min} to {max}',
  'composer.stepSize.auto': 'Auto ({min}–{max})',
  'composer.stepSize.compact': 'Compact ({min}–{max})',
  'composer.stepSize.standard': 'Standard ({min}–{max})',
  'composer.stepSize.detailed': 'Detailed ({min}–{max})',
  'composer.unconfiguredPrefix': 'Add your {provider} API key or proxy token in',
  'composer.unconfiguredSettings': 'settings',
  'composer.unconfiguredSuffix': 'to enable Send.',

  'status.waiting': 'Waiting for {provider}…',
  'status.streaming': 'Streaming…',
  'status.stopped': 'Stopped — partial reply kept.',

  'roadmap.steps.one': '{count} step',
  'roadmap.steps.other': '{count} steps',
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
  'settings.test': 'Test configuration',
  'settings.testing': 'Testing…',
  'settings.testSuccess': 'Connection OK — model {model} responded in {seconds} s',
  'settings.testFailed': 'Test failed',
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

  'nodeChat.title': 'Chat about this step',
  'nodeChat.intro':
    'Ask about this step — explanations, examples or why it comes where it does.',
  'nodeChat.composerAria': 'Ask about this step',
  'nodeChat.placeholder': 'Ask about this step...',
  'nodeChat.send': 'Send',
  'nodeChat.stop': 'Stop',
  'nodeChat.starterExplain': 'Explain this step more simply',
  'nodeChat.starterExample': 'Give me a practical exercise for this step',
  'nodeChat.starterPrerequisite': 'Why does this step come where it does?',
  'nodeChat.thinking': 'Thinking…',
  'nodeChat.answering': 'Answering…',
  'nodeChat.stopped': 'Stopped — partial answer kept.',
  'nodeChat.tabsLabel': 'Step views',
  'nodeChat.tabDetails': 'Details',
  'nodeChat.tabChat': 'Chat',
} as const

/** Every message key the app knows about. */
export type MessageKey = keyof typeof enUS
