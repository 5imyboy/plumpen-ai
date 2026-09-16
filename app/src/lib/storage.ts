import type { Conversation } from './types'

const KEY = 'plumpen:conversations'

/**
 * localStorage is per-origin and per-browser. It survives reloads, but will not
 * carry over from browser development into a packaged desktop app later, since
 * that runs under a different origin. Fine for v1.
 *
 * Every access is guarded: storage can be unavailable or full (private windows,
 * blocked site data), and losing history should never take the UI down with it.
 */
export function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as Conversation[]) : []
  } catch {
    return []
  }
}

export function saveConversations(conversations: Conversation[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(conversations))
  } catch {
    // Quota exceeded or storage blocked; the in-memory session still works.
  }
}

/** First user message, trimmed to something that fits the sidebar. */
export function titleFrom(text: string): string {
  const clean = text.trim().replace(/\s+/g, ' ')
  if (!clean) return 'New chat'
  return clean.length > 40 ? `${clean.slice(0, 40)}...` : clean
}
