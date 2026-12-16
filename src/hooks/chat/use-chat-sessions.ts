/**
 * React binding for the chat session store.
 *
 * Owns the list of sessions and the active selection. A fresh conversation
 * starts as an unlisted draft and only appears in the sidebar after its first
 * user message. Every change is persisted (debounced, because a streaming
 * reply emits a new transcript per animation frame), answering whether storage
 * accepted the write so the UI can warn once.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { RoadmapStepSize } from '@/utils/roadmap/prompt'
import { isStorageAvailable } from '@/services/settings/llm-settings'
import type { RoadmapChatMessage } from '@/hooks/streaming/use-chat-stream'
import type { StudyKit } from '@/types/study'
import {
  MAX_SESSIONS,
  capSessions,
  createSession,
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

/** Delay before writing; streaming grows the transcript every frame. */
const SAVE_DEBOUNCE_MS = 250

export interface UseChatSessions {
  /** Listed sessions only (drafts are hidden), newest first. */
  sessions: ChatSession[]
  /** Id of the active session, always valid (a draft if necessary). */
  activeId: string
  /** Active session regardless of whether it is listed yet. */
  activeSession: ChatSession
  /** Start a fresh, isolated conversation and make it active. */
  create: () => string
  /** Make an existing session active. */
  select: (id: string) => void
  /** Rename a session; a blank name falls back to the auto title. */
  rename: (id: string, title: string) => void
  /** Delete a session and select a sensible next one. */
  remove: (id: string) => void
  /** Replace a session's transcript (called by the controlled chat hook). */
  updateMessages: (id: string, messages: RoadmapChatMessage[]) => void
  /** Store a session's step-size choice. */
  updateStepSize: (id: string, size: RoadmapStepSize) => void
  /** Merge generated or edited study artifacts into a session. */
  updateStudyKit: (id: string, patch: Partial<StudyKit>) => void
  /** False when storage is blocked, absent or full. */
  storageAvailable: boolean
  /** Whether the most recent write reached storage. */
  persisted: boolean
}

function initialState(): { sessions: ChatSession[]; activeId: string } {
  const loaded = loadSessions()
  if (loaded.sessions.length > 0) {
    return {
      sessions: loaded.sessions,
      activeId: loaded.activeId ?? loaded.sessions[0].id,
    }
  }
  const draft = createSession()
  return { sessions: [draft], activeId: draft.id }
}

export function useChatSessions(): UseChatSessions {
  const [state, setState] = useState(initialState)
  const [storageAvailable, setStorageAvailable] = useState(() => isStorageAvailable())
  const [persisted, setPersisted] = useState(true)

  useEffect(() => {
    setStorageAvailable(isStorageAvailable())
  }, [])

  useEffect(() => {
    const listed = sortSessions(state.sessions.filter(isListedSession))
    const activeId = listed.some((session) => session.id === state.activeId)
      ? state.activeId
      : (listed[0]?.id ?? null)

    const timer = setTimeout(() => {
      const ok = saveSessions(listed, activeId)
      setPersisted(ok)
      setStorageAvailable(isStorageAvailable())
    }, SAVE_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [state])

  const create = useCallback(() => {
    const draft = createSession()
    setState((prev) => ({
      // Drop stale empty drafts so "New chat" never piles them up.
      sessions: [
        ...prev.sessions.filter(
          (session) => isListedSession(session) || session.messages.length > 0,
        ),
        draft,
      ],
      activeId: draft.id,
    }))
    return draft.id
  }, [])

  const select = useCallback((id: string) => {
    setState((prev) =>
      prev.sessions.some((session) => session.id === id) && prev.activeId !== id
        ? { ...prev, activeId: id }
        : prev,
    )
  }, [])

  const rename = useCallback((id: string, title: string) => {
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((session) =>
        session.id === id ? renameSession(session, title) : session,
      ),
    }))
  }, [])

  const remove = useCallback((id: string) => {
    setState((prev) => {
      const remaining = prev.sessions.filter((session) => session.id !== id)
      if (prev.activeId !== id) {
        return { sessions: remaining, activeId: prev.activeId }
      }

      const next = sortSessions(remaining.filter(isListedSession))[0]
      if (next) return { sessions: remaining, activeId: next.id }

      const draft = createSession()
      return { sessions: [draft], activeId: draft.id }
    })
  }, [])

  const updateMessages = useCallback(
    (id: string, messages: RoadmapChatMessage[]) => {
      setState((prev) => {
        const sessions = prev.sessions.map((session) =>
          session.id === id ? withMessages(session, messages) : session,
        )
        return {
          ...prev,
          sessions: capSessions(sessions, MAX_SESSIONS, prev.activeId),
        }
      })
    },
    [],
  )

  const updateStepSize = useCallback((id: string, size: RoadmapStepSize) => {
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((session) =>
        session.id === id ? withStepSize(session, size) : session,
      ),
    }))
  }, [])

  const updateStudyKit = useCallback((id: string, patch: Partial<StudyKit>) => {
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((session) =>
        session.id === id ? withStudyKit(session, patch) : session,
      ),
    }))
  }, [])

  const sessions = useMemo(
    () => sortSessions(state.sessions.filter(isListedSession)),
    [state.sessions],
  )

  const activeSession = useMemo(
    () =>
      state.sessions.find((session) => session.id === state.activeId) ??
      state.sessions[0] ??
      createSession(),
    [state],
  )

  return {
    sessions,
    activeId: activeSession.id,
    activeSession,
    create,
    select,
    rename,
    remove,
    updateMessages,
    updateStepSize,
    updateStudyKit,
    storageAvailable,
    persisted,
  }
}
