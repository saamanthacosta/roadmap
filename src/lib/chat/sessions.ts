/**
 * Chat session store — one versioned `localStorage` key holding every
 * conversation the user owns.
 *
 * A `ChatSession` bundles its own transcript (including the per-turn roadmap
 * and terminal metadata), its step-size choice and timestamps, so switching
 * sessions restores an isolated context without touching the chat engine.
 *
 * Everything here is pure and defensive: arbitrary JSON is normalized instead
 * of trusted, a bad payload starts clean, and blocked or full storage falls
 * back to an in-memory list. The UI binding lives in `use-chat-sessions.ts`.
 */
import type { RoadmapStepSize } from '../roadmap/prompt'
import type { RoadmapChatMessage } from '../streaming/use-chat-stream'

/** The one versioned key the session list owns. */
export const CHAT_SESSIONS_STORAGE_KEY = 'roadmap.chat.sessions.v1'

/** Schema version stored alongside the sessions so old payloads can be discarded. */
export const CHAT_SESSIONS_VERSION = 1

/** Upper bound on listed sessions; the least-recently-updated one is pruned. */
export const MAX_SESSIONS = 50

/** Longest auto-derived title before it is truncated at a word boundary. */
export const SESSION_TITLE_MAX = 60

/** Approximate sizes the composer can request, in render order. */
const STEP_SIZES: readonly RoadmapStepSize[] = ['auto', 'compact', 'standard', 'detailed']

/** One isolated conversation and everything needed to restore it. */
export interface ChatSession {
  /** UUID; never derived from the title. */
  id: string
  /** Auto-derived or user-edited title; empty until the first user message. */
  title: string
  /** Creation time (epoch ms). */
  createdAt: number
  /** Last change time (epoch ms); drives newest-first order and pruning. */
  updatedAt: number
  /** Full transcript, including per-turn roadmap and terminal metadata. */
  messages: RoadmapChatMessage[]
  /** Node-count band to build the next request with. */
  stepSize: RoadmapStepSize
}

/** Options accepted by `createSession`, mostly to keep tests deterministic. */
export interface CreateSessionOptions {
  id?: string
  title?: string
  createdAt?: number
  updatedAt?: number
  messages?: RoadmapChatMessage[]
  stepSize?: RoadmapStepSize
}

/**
 * Generate a UUID, preferring the platform `crypto.randomUUID()` and falling
 * back to an RFC 4122 v4 string for older runtimes (or tests without crypto).
 */
export function createSessionId(): string {
  const platform = typeof crypto !== 'undefined' ? crypto : undefined
  if (platform && typeof platform.randomUUID === 'function') return platform.randomUUID()

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = (Math.random() * 16) | 0
    const value = char === 'x' ? random : (random & 0x3) | 0x8
    return value.toString(16)
  })
}

/** Build a session with sensible defaults. */
export function createSession(options: CreateSessionOptions = {}): ChatSession {
  const now = Date.now()
  return {
    id: options.id ?? createSessionId(),
    title: options.title ?? '',
    createdAt: options.createdAt ?? now,
    updatedAt: options.updatedAt ?? now,
    messages: options.messages ?? [],
    stepSize: options.stepSize ?? 'auto',
  }
}

/** First user turn's text, or `undefined` when the session has none yet. */
export function firstUserContent(messages: RoadmapChatMessage[]): string | undefined {
  const first = messages.find((message) => message.role === 'user')
  return first?.content
}

/**
 * Derive a readable title from a prompt: whitespace is collapsed and long text
 * is truncated at a word boundary with an ellipsis. An empty prompt keeps the
 * caller's fallback (usually an empty string, so the UI shows "New chat").
 */
export function deriveSessionTitle(
  text: string | undefined,
  fallback = '',
): string {
  const collapsed = (text ?? '').replace(/\s+/g, ' ').trim()
  if (!collapsed) return fallback
  if (collapsed.length <= SESSION_TITLE_MAX) return collapsed

  const slice = collapsed.slice(0, SESSION_TITLE_MAX)
  const lastSpace = slice.lastIndexOf(' ')
  const cut = lastSpace > SESSION_TITLE_MAX * 0.6 ? slice.slice(0, lastSpace) : slice
  return `${cut.trimEnd()}…`
}

/** True once a session has a user turn, which is what lists it in the sidebar. */
export function isListedSession(session: ChatSession): boolean {
  return session.messages.some((message) => message.role === 'user')
}

/** Newest-first order by last change, then by creation for stable ties. */
export function sortSessions(sessions: ChatSession[]): ChatSession[] {
  return [...sessions].sort((a, b) => {
    if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt
    return b.createdAt - a.createdAt
  })
}

/**
 * Enforce the session cap by dropping the least-recently-updated sessions.
 * `keepId` is preserved even if it would otherwise be pruned (e.g. the active
 * session), and the result is newest-first.
 */
export function capSessions(
  sessions: ChatSession[],
  max = MAX_SESSIONS,
  keepId?: string,
): ChatSession[] {
  const sorted = sortSessions(sessions)
  if (sorted.length <= max) return sorted

  const kept = sorted.slice(0, max)
  if (!keepId || kept.some((session) => session.id === keepId)) return kept

  const active = sorted.find((session) => session.id === keepId)
  if (!active) return kept
  return [...kept.slice(0, max - 1), active]
}

/** Apply a new transcript, deriving the auto title on the first user turn. */
export function withMessages(
  session: ChatSession,
  messages: RoadmapChatMessage[],
): ChatSession {
  const title =
    session.title.trim() || deriveSessionTitle(firstUserContent(messages), '')
  return { ...session, messages, title, updatedAt: Date.now() }
}

/** Apply a step-size choice and mark the session as changed. */
export function withStepSize(
  session: ChatSession,
  stepSize: RoadmapStepSize,
): ChatSession {
  if (session.stepSize === stepSize) return session
  return { ...session, stepSize, updatedAt: Date.now() }
}

/**
 * Rename a session. A blank name falls back to the auto-derived title (or stays
 * empty when there is no user prompt yet, so the UI can show its label).
 */
export function renameSession(session: ChatSession, title: string): ChatSession {
  const trimmed = title.trim()
  const nextTitle = trimmed || deriveSessionTitle(firstUserContent(session.messages), '')
  if (nextTitle === session.title) return session
  return { ...session, title: nextTitle, updatedAt: Date.now() }
}

/** Result of loading the persisted list. */
export interface LoadedSessions {
  sessions: ChatSession[]
  activeId: string | null
}

function getStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined
  }
}

function isStepSize(value: unknown): value is RoadmapStepSize {
  return typeof value === 'string' && (STEP_SIZES as readonly string[]).includes(value)
}

function normalizeMessage(value: unknown): RoadmapChatMessage | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const record = value as Record<string, unknown>
  if (record['role'] !== 'user' && record['role'] !== 'assistant') return undefined
  if (typeof record['content'] !== 'string') return undefined
  // Preserve the optional per-turn UI fields; they are plain JSON already.
  const message = { ...(record as unknown as RoadmapChatMessage) }
  // A stream cannot survive a reload: a turn persisted mid-flight has no run
  // behind it anymore, so present it as an interrupted (`stopped`) reply rather
  // than letting the view wait forever for tokens that will never arrive.
  if (message.role === 'assistant' && message.streamStatus === 'streaming') {
    message.streamStatus = 'stopped'
  }
  return message
}

function normalizeSession(value: unknown): ChatSession | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const record = value as Record<string, unknown>

  const id = typeof record['id'] === 'string' ? record['id'].trim() : ''
  if (!id) return undefined

  const now = Date.now()
  const createdAt = finiteNumber(record['createdAt']) ?? now
  const updatedAt = finiteNumber(record['updatedAt']) ?? createdAt
  const messages = Array.isArray(record['messages'])
    ? record['messages']
        .map(normalizeMessage)
        .filter((message): message is RoadmapChatMessage => message !== undefined)
    : []
  const title = typeof record['title'] === 'string' ? record['title'].trim() : ''
  const stepSize = isStepSize(record['stepSize']) ? record['stepSize'] : 'auto'

  return { id, title, createdAt, updatedAt, messages, stepSize }
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

/**
 * Read and normalize the persisted sessions. Corrupt JSON, an unknown version,
 * missing fields or invalid entries never throw; an unusable payload yields an
 * empty list so the caller can start a fresh draft. The active id falls back to
 * the newest listed session.
 */
export function loadSessions(): LoadedSessions {
  const storage = getStorage()
  if (!storage) return { sessions: [], activeId: null }

  let raw: string | null
  try {
    raw = storage.getItem(CHAT_SESSIONS_STORAGE_KEY)
  } catch {
    return { sessions: [], activeId: null }
  }
  if (!raw) return { sessions: [], activeId: null }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { sessions: [], activeId: null }
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return { sessions: [], activeId: null }
  }

  const record = parsed as Record<string, unknown>
  if (record['version'] !== CHAT_SESSIONS_VERSION) {
    return { sessions: [], activeId: null }
  }

  const rawSessions = Array.isArray(record['sessions']) ? record['sessions'] : []
  const sessions = capSessions(
    rawSessions
      .map(normalizeSession)
      .filter((session): session is ChatSession => session !== undefined),
  )
  const storedActiveId = typeof record['activeId'] === 'string' ? record['activeId'] : null
  const activeId =
    storedActiveId && sessions.some((session) => session.id === storedActiveId)
      ? storedActiveId
      : (sessions[0]?.id ?? null)

  return { sessions, activeId }
}

/**
 * Persist the listed sessions (drafts are transient) newest-first, returning
 * whether storage accepted the write. Never throws.
 */
export function saveSessions(
  sessions: ChatSession[],
  activeId: string | null,
): boolean {
  const storage = getStorage()
  if (!storage) return false

  const listed = capSessions(sessions.filter(isListedSession))
  try {
    storage.setItem(
      CHAT_SESSIONS_STORAGE_KEY,
      JSON.stringify({
        version: CHAT_SESSIONS_VERSION,
        sessions: listed,
        activeId,
      }),
    )
    return true
  } catch {
    return false
  }
}
