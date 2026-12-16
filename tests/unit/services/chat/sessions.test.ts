import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CHAT_SESSIONS_STORAGE_KEY,
  CHAT_SESSIONS_VERSION,
  LEGACY_CHAT_SESSIONS_STORAGE_KEY,
  LEGACY_CHAT_SESSIONS_VERSION,
  MAX_SESSIONS,
  SESSION_TITLE_MAX,
  capSessions,
  createSession,
  createSessionId,
  deriveSessionTitle,
  isListedSession,
  loadSessions,
  renameSession,
  saveSessions,
  sortSessions,
  withMessages,
  withStepSize,
  withStudyKit,
  type ChatSession,
} from '@/services/chat/sessions'

/** Minimal in-memory `localStorage` for the node test environment. */
function createMemoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (key: string) => (map.has(key) ? (map.get(key) as string) : null),
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key)
    },
    setItem: (key: string, value: string) => {
      map.set(key, String(value))
    },
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', createMemoryStorage())
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Write a raw payload straight to the versioned key. */
function writeRaw(payload: unknown): void {
  localStorage.setItem(
    CHAT_SESSIONS_STORAGE_KEY,
    typeof payload === 'string' ? payload : JSON.stringify(payload),
  )
}

/** Write a raw payload to the legacy v1 key. */
function writeLegacyRaw(payload: unknown): void {
  localStorage.setItem(LEGACY_CHAT_SESSIONS_STORAGE_KEY, JSON.stringify(payload))
}

function listedSession(overrides: Partial<ChatSession> = {}): ChatSession {
  return createSession({
    createdAt: 1_000,
    updatedAt: 1_000,
    messages: [{ role: 'user', content: 'Learn Rust' }],
    ...overrides,
  })
}

describe('createSessionId', () => {
  it('returns a v4-shaped UUID', () => {
    expect(createSessionId()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    )
  })

  it('returns a new id each time', () => {
    expect(createSessionId()).not.toBe(createSessionId())
  })
})

describe('createSession', () => {
  it('starts as an empty draft with the auto step size', () => {
    const session = createSession()

    expect(session.id).toBeTruthy()
    expect(session.title).toBe('')
    expect(session.messages).toEqual([])
    expect(session.stepSize).toBe('auto')
    expect(session.studyKit).toEqual({})
    expect(session.createdAt).toBe(session.updatedAt)
  })

  it('accepts deterministic overrides', () => {
    const session = createSession({
      id: 'fixed',
      title: 'Learn Rust',
      createdAt: 5,
      updatedAt: 6,
      stepSize: 'detailed',
    })

    expect(session).toMatchObject({
      id: 'fixed',
      title: 'Learn Rust',
      createdAt: 5,
      updatedAt: 6,
      stepSize: 'detailed',
    })
  })
})

describe('deriveSessionTitle', () => {
  it('collapses whitespace and trims', () => {
    expect(deriveSessionTitle('  Learn \n  Rust  ')).toBe('Learn Rust')
  })

  it('falls back for empty input', () => {
    expect(deriveSessionTitle('   ', 'New chat')).toBe('New chat')
    expect(deriveSessionTitle(undefined, 'New chat')).toBe('New chat')
  })

  it('keeps a short prompt intact', () => {
    expect(deriveSessionTitle('Pass AWS SAA')).toBe('Pass AWS SAA')
  })

  it('truncates a long prompt at a word boundary', () => {
    const title = deriveSessionTitle('word '.repeat(40))
    expect(title.length).toBeLessThanOrEqual(SESSION_TITLE_MAX + 1)
    expect(title.endsWith('…')).toBe(true)
    expect(title).not.toContain('  ')
  })
})

describe('isListedSession', () => {
  it('is false for a draft and true after the first user turn', () => {
    const draft = createSession()
    expect(isListedSession(draft)).toBe(false)
    expect(isListedSession(withMessages(draft, [{ role: 'user', content: 'hi' }]))).toBe(true)
  })
})

describe('withMessages', () => {
  it('derives the title from the first user prompt once', () => {
    const draft = createSession()
    const first = withMessages(draft, [
      { role: 'user', content: 'Learn Rust' },
      { role: 'assistant', content: '' },
    ])
    expect(first.title).toBe('Learn Rust')

    const second = withMessages(first, [
      ...first.messages,
      { role: 'user', content: 'Now AWS' },
    ])
    expect(second.title).toBe('Learn Rust')
  })

  it('keeps a user-renamed title', () => {
    const renamed = renameSession(listedSession(), 'My custom plan')
    const next = withMessages(renamed, [
      ...renamed.messages,
      { role: 'user', content: 'more' },
    ])
    expect(next.title).toBe('My custom plan')
  })
})

describe('renameSession', () => {
  it('trims a custom title', () => {
    expect(renameSession(listedSession(), '  Custom  ').title).toBe('Custom')
  })

  it('falls back to the auto title for a blank name', () => {
    expect(renameSession(listedSession(), '   ').title).toBe('Learn Rust')
  })

  it('keeps an empty title when there is no user prompt', () => {
    const draft = createSession()
    expect(renameSession(draft, '   ').title).toBe('')
  })
})

describe('withStepSize', () => {
  it('stores the choice and leaves other fields alone', () => {
    const session = listedSession()
    const next = withStepSize(session, 'compact')
    expect(next.stepSize).toBe('compact')
    expect(next.messages).toBe(session.messages)
  })

  it('returns the same reference for an unchanged size', () => {
    const session = listedSession({ stepSize: 'compact' })
    expect(withStepSize(session, 'compact')).toBe(session)
  })
})

describe('withStudyKit', () => {
  const studyCards = {
    cards: [{ id: 'ownership', front: 'Ownership', back: 'One owner at a time.' }],
    marks: {},
  }

  it('merges a patch and preserves other artifacts', () => {
    const session = listedSession({
      studyKit: {
        studyCards,
        mindMap: { root: { id: 'root', label: 'Rust', children: [] } },
      },
    })

    const next = withStudyKit(session, {
      questionCards: {
        cards: [{ id: 'q', prompt: 'p', kind: 'input', answer: 'a' }],
        attempts: {},
      },
    })

    expect(next.studyKit.questionCards?.cards).toHaveLength(1)
    expect(next.studyKit.studyCards).toEqual(studyCards)
    expect(next.studyKit.mindMap?.root.label).toBe('Rust')
  })

  it('replaces only the artifact in the patch', () => {
    const session = listedSession({ studyKit: { studyCards } })
    const regenerated = {
      cards: [{ id: 'new', front: 'New', back: 'Back' }],
      marks: {},
    }

    const next = withStudyKit(session, { studyCards: regenerated })

    expect(next.studyKit.studyCards).toEqual(regenerated)
  })

  it('normalizes an invalid patch instead of trusting it', () => {
    const session = listedSession()
    const next = withStudyKit(session, {
      studyCards: {
        cards: [{ id: 'x', front: '', back: 'b' }],
        marks: {},
      },
    })

    expect(next.studyKit.studyCards).toBeUndefined()
  })

  it('marks the session as changed', () => {
    const session = listedSession({ updatedAt: 1 })
    expect(withStudyKit(session, { studyCards }).updatedAt).toBeGreaterThan(1)
  })
})

describe('sortSessions and capSessions', () => {
  it('sorts newest-updated first, then newest-created', () => {
    const a = listedSession({ id: 'a', createdAt: 1, updatedAt: 10 })
    const b = listedSession({ id: 'b', createdAt: 2, updatedAt: 30 })
    const c = listedSession({ id: 'c', createdAt: 3, updatedAt: 20 })

    expect(sortSessions([a, b, c]).map((session) => session.id)).toEqual(['b', 'c', 'a'])
  })

  it('prunes the least-recently-updated session past the cap', () => {
    const sessions = Array.from({ length: MAX_SESSIONS + 3 }, (_, index) =>
      listedSession({ id: `s${index}`, updatedAt: index }),
    )

    const capped = capSessions(sessions)

    expect(capped).toHaveLength(MAX_SESSIONS)
    expect(capped.some((session) => session.id === 's0')).toBe(false)
    expect(capped[0].id).toBe(`s${MAX_SESSIONS + 2}`)
  })

  it('keeps the active session even when it is the oldest', () => {
    const sessions = Array.from({ length: MAX_SESSIONS + 1 }, (_, index) =>
      listedSession({ id: `s${index}`, updatedAt: index }),
    )

    const capped = capSessions(sessions, MAX_SESSIONS, 's0')

    expect(capped).toHaveLength(MAX_SESSIONS)
    expect(capped.some((session) => session.id === 's0')).toBe(true)
  })
})

describe('save and load round-trip', () => {
  it('persists listed sessions, the active id and the version', () => {
    const session = listedSession({ id: 'keep-me', title: 'Learn Rust', stepSize: 'detailed' })
    const draft = createSession({ id: 'draft' })

    expect(saveSessions([session, draft], 'keep-me')).toBe(true)

    const raw = JSON.parse(localStorage.getItem(CHAT_SESSIONS_STORAGE_KEY) as string)
    expect(raw.version).toBe(CHAT_SESSIONS_VERSION)
    expect(raw.activeId).toBe('keep-me')
    expect(raw.sessions).toHaveLength(1)
    expect(raw.sessions[0].id).toBe('keep-me')

    const loaded = loadSessions()
    expect(loaded.activeId).toBe('keep-me')
    expect(loaded.sessions).toHaveLength(1)
    expect(loaded.sessions[0]).toMatchObject({
      id: 'keep-me',
      title: 'Learn Rust',
      stepSize: 'detailed',
    })
  })

  it('round-trips a transcript with roadmap metadata', () => {
    const message = {
      role: 'assistant' as const,
      content: '{"nodes":[]}',
      streamStatus: 'done' as const,
      roadmap: { title: 'Rust', topic: 'Rust', nodes: [] },
    }
    const session = listedSession({ messages: [{ role: 'user', content: 'hi' }, message] })

    saveSessions([session], session.id)

    const loaded = loadSessions()
    expect(loaded.sessions[0].messages[1]).toMatchObject({
      content: '{"nodes":[]}',
      streamStatus: 'done',
      roadmap: { title: 'Rust' },
    })
  })
})

describe('study kit persistence', () => {
  const studyKit = {
    questionCards: {
      cards: [
        {
          id: 'q',
          prompt: 'Which trait owns a value?',
          kind: 'choice' as const,
          choices: ['Copy', 'Sized'],
          answer: 'Sized',
        },
      ],
      attempts: { q: { answer: 'Sized', correct: true } },
    },
    interviewQuestions: {
      questions: [
        { id: 'i', question: 'Why ownership?', answer: 'Memory safety.', tips: ['Be concise.'] },
      ],
      marks: { i: 'confident' as const },
    },
    studyCards: {
      cards: [{ id: 's', front: 'Ownership', back: 'One owner.' }],
      marks: { s: 'known' as const },
    },
    mindMap: { root: { id: 'root', label: 'Rust', children: [] } },
    cheatSheet: {
      sections: [{ title: 'Ownership', points: ['A value has one owner.'] }],
    },
  }

  it('round-trips artifacts and progress', () => {
    const session = listedSession({ studyKit })

    saveSessions([session], session.id)
    const loaded = loadSessions()

    expect(loaded.sessions[0].studyKit).toEqual(studyKit)
  })

  it('normalizes unknown or invalid stored artifacts', () => {
    writeRaw({
      version: CHAT_SESSIONS_VERSION,
      activeId: 's',
      sessions: [
        {
          id: 's',
          messages: [{ role: 'user', content: 'Learn Rust' }],
          studyKit: {
            studyCards: {
              cards: [
                { id: 'ok', front: 'Front', back: 'Back', extra: 'ignored' },
                { id: 'ok', front: 'Duplicate', back: 'Back' },
                { id: 'bad', front: 42, back: 'Back' },
              ],
              marks: { ok: 'known', missing: 'known', bad: 'not-a-mark' },
            },
            questionCards: 'not-an-object',
          },
        },
      ],
    })

    const kit = loadSessions().sessions[0].studyKit

    expect(kit.studyCards?.cards).toEqual([{ id: 'ok', front: 'Front', back: 'Back' }])
    expect(kit.studyCards?.marks).toEqual({ ok: 'known' })
    expect(kit.questionCards).toBeUndefined()
  })

  it('drops a malformed persisted cheat sheet but keeps sibling artifacts and marks', () => {
    writeRaw({
      version: CHAT_SESSIONS_VERSION,
      activeId: 's',
      sessions: [
        {
          id: 's',
          messages: [{ role: 'user', content: 'Learn Rust' }],
          studyKit: {
            cheatSheet: {
              sections: [
                { title: '   ', points: ['orphan point'] },
                { title: 'Empty', points: [] },
              ],
            },
            studyCards: {
              cards: [{ id: 's', front: 'Ownership', back: 'One owner.' }],
              marks: { s: 'known' },
            },
          },
        },
      ],
    })

    const kit = loadSessions().sessions[0].studyKit

    expect(kit.cheatSheet).toBeUndefined()
    expect(kit.studyCards?.cards).toHaveLength(1)
    expect(kit.studyCards?.marks).toEqual({ s: 'known' })
  })
})

describe('legacy v1 migration', () => {
  const legacySession = {
    id: 'legacy',
    title: 'Learn Rust',
    createdAt: 1_000,
    updatedAt: 2_000,
    stepSize: 'detailed',
    messages: [
      { role: 'user', content: 'Learn Rust' },
      { role: 'assistant', content: '{"title":"Rust"}', streamStatus: 'done' },
    ],
  }

  it('loads every v1 session, transcript and step size with an empty study kit', () => {
    writeLegacyRaw({
      version: LEGACY_CHAT_SESSIONS_VERSION,
      activeId: 'legacy',
      sessions: [legacySession],
    })

    const loaded = loadSessions()

    expect(loaded.activeId).toBe('legacy')
    expect(loaded.sessions).toHaveLength(1)
    expect(loaded.sessions[0]).toMatchObject({
      id: 'legacy',
      title: 'Learn Rust',
      stepSize: 'detailed',
    })
    expect(loaded.sessions[0].messages).toHaveLength(2)
    expect(loaded.sessions[0].studyKit).toEqual({})
  })

  it('re-saves a migrated payload under v2 and leaves v1 untouched', () => {
    const legacy = {
      version: LEGACY_CHAT_SESSIONS_VERSION,
      activeId: 'legacy',
      sessions: [legacySession],
    }
    writeLegacyRaw(legacy)

    const loaded = loadSessions()
    expect(localStorage.getItem(CHAT_SESSIONS_STORAGE_KEY)).toBeNull()

    expect(saveSessions(loaded.sessions, loaded.activeId)).toBe(true)

    const current = JSON.parse(localStorage.getItem(CHAT_SESSIONS_STORAGE_KEY) as string)
    expect(current.version).toBe(CHAT_SESSIONS_VERSION)
    expect(current.sessions[0].studyKit).toEqual({})
    expect(
      JSON.parse(localStorage.getItem(LEGACY_CHAT_SESSIONS_STORAGE_KEY) as string),
    ).toEqual(legacy)
  })

  it('prefers a v2 payload over v1', () => {
    writeLegacyRaw({
      version: LEGACY_CHAT_SESSIONS_VERSION,
      activeId: 'old',
      sessions: [listedSession({ id: 'old' })],
    })
    writeRaw({
      version: CHAT_SESSIONS_VERSION,
      activeId: 'new',
      sessions: [listedSession({ id: 'new' })],
    })

    expect(loadSessions().activeId).toBe('new')
  })

  it('does not fall back to v1 when the v2 version is unknown', () => {
    writeLegacyRaw({
      version: LEGACY_CHAT_SESSIONS_VERSION,
      activeId: 'old',
      sessions: [listedSession({ id: 'old' })],
    })
    writeRaw({
      version: 999,
      activeId: 'new',
      sessions: [listedSession({ id: 'new' })],
    })

    expect(loadSessions()).toEqual({ sessions: [], activeId: null })
  })
})

describe('loadSessions — defensive parsing', () => {
  it('starts empty for corrupt JSON', () => {
    writeRaw('{ not json')
    expect(loadSessions()).toEqual({ sessions: [], activeId: null })
  })

  it('starts empty for an unknown version', () => {
    writeRaw({ version: 999, sessions: [listedSession()] })
    expect(loadSessions()).toEqual({ sessions: [], activeId: null })
  })

  it('starts empty for a non-object payload', () => {
    writeRaw('[]')
    expect(loadSessions()).toEqual({ sessions: [], activeId: null })
  })

  it('skips invalid sessions and normalizes the rest', () => {
    writeRaw({
      version: CHAT_SESSIONS_VERSION,
      activeId: 'valid',
      sessions: [
        { id: '', title: 'no id' },
        { id: 'valid', title: '  Learn Go  ', messages: [], stepSize: 'bogus' },
        {
          id: 'with-messages',
          messages: [
            { role: 'user', content: 'hi' },
            { role: 'system', content: 'not allowed' },
            { role: 'assistant', content: 42 },
          ],
        },
      ],
    })

    const loaded = loadSessions()
    expect(loaded.sessions.map((session) => session.id)).toEqual(['valid', 'with-messages'])
    const valid = loaded.sessions.find((session) => session.id === 'valid')
    expect(valid?.title).toBe('Learn Go')
    expect(valid?.stepSize).toBe('auto')

    const withMessages = loaded.sessions.find((session) => session.id === 'with-messages')
    expect(withMessages?.messages).toEqual([{ role: 'user', content: 'hi' }])
  })

  it('turns a mid-stream persisted turn into an interrupted reply', () => {
    writeRaw({
      version: CHAT_SESSIONS_VERSION,
      activeId: 's',
      sessions: [
        {
          id: 's',
          messages: [
            { role: 'user', content: 'Learn Rust' },
            { role: 'assistant', content: '{"title"', streamStatus: 'streaming' },
            { role: 'assistant', content: 'answer', streamStatus: 'done' },
          ],
        },
      ],
    })

    const messages = loadSessions().sessions[0].messages

    // No run survives the reload, so the live placeholder reads as stopped;
    // settled turns keep their own status.
    expect(messages[1].streamStatus).toBe('stopped')
    expect(messages[1].content).toBe('{"title"')
    expect(messages[2].streamStatus).toBe('done')
  })

  it('falls back to the newest session when the stored active id is unknown', () => {
    const older = listedSession({ id: 'older', updatedAt: 10 })
    const newer = listedSession({ id: 'newer', updatedAt: 20 })
    writeRaw({
      version: CHAT_SESSIONS_VERSION,
      activeId: 'missing',
      sessions: [older, newer],
    })

    expect(loadSessions().activeId).toBe('newer')
  })
})

describe('storage failures', () => {
  it('reports false and keeps working when the write throws', () => {
    const storage = createMemoryStorage()
    storage.setItem = () => {
      throw new Error('quota exceeded')
    }
    vi.stubGlobal('localStorage', storage)

    expect(saveSessions([listedSession()], 'x')).toBe(false)
    expect(loadSessions()).toEqual({ sessions: [], activeId: null })
  })

  it('starts empty when storage is absent', () => {
    vi.stubGlobal('localStorage', undefined)

    expect(loadSessions()).toEqual({ sessions: [], activeId: null })
    expect(saveSessions([listedSession()], 'x')).toBe(false)
  })
})
