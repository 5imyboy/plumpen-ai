export type Role = 'user' | 'assistant'

export interface Message {
  id: string
  role: Role
  /** The visible reply. */
  content: string
  /** Thinking tokens, streamed separately by reasoning models (Qwen3.5, DeepSeek...). */
  reasoning?: string
  /** Set when generation was stopped by the user rather than finishing. */
  stopped?: boolean
  /** Set when the request failed; `content` then holds the error text. */
  error?: boolean
}

export interface Conversation {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  messages: Message[]
}

/** One entry from GET /v1/models. */
export interface ModelInfo {
  id: string
  /** llama.cpp router extension: 'loaded' | 'sleeping' | 'unloaded' | 'loading'. */
  status: string
  /**
   * Whether the preset actually names a model to run.
   *
   * llama-server ships a built-in `default` preset that names none. Selecting it
   * makes the router spawn a nested router that never serves a completion, so the
   * request hangs forever. Such entries must never be offered as a choice.
   */
  runnable: boolean
}

/** Resident in memory, so the first token comes back quickly. */
export const isResident = (m: ModelInfo): boolean =>
  m.status === 'loaded' || m.status === 'sleeping'

export type ChatStatus = 'idle' | 'connecting' | 'streaming' | 'error'

export const newId = (): string =>
  // crypto.randomUUID needs a secure context; localhost and tauri:// both qualify,
  // but fall back anyway so a LAN-IP dev server over plain http still works.
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`
