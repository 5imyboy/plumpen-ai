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
  /** Which model wrote this reply. Missing on chats saved before it was recorded. */
  model?: string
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

/** A content report, as worker/src/index.ts expects it. */
export interface Report {
  category: string
  description: string
  /** null unless the user chose to include the reply. */
  reply: string | null
  model: string
  appVersion: string
  platform: string
}

/** Every inference backend throws this for failures worth showing the user. */
export class LlamaError extends Error {}

export interface StreamHandlers {
  /** A piece of the visible reply. */
  onContent(delta: string): void
  /** A piece of the model's thinking. Reasoning models emit these before any content. */
  onReasoning(delta: string): void
  /** Fired once, when the first token of any kind arrives. */
  onFirstToken?(): void
}

export interface StreamOptions extends StreamHandlers {
  model: string
  messages: Message[]
  signal: AbortSignal
  /** Reasoning models loop forever on small prompts; default off. */
  thinking: boolean
}

/** One downloadable model, as the on-device engine reports it (engine/models.rs). */
export interface CatalogModel {
  id: string
  name: string
  note: string
  sizeBytes: number
  /** Phone RAM below which the model probably won't run. */
  minRamGb: number
  /** 'partial' is a stopped download that resumes where it left off. */
  state: 'downloaded' | 'downloading' | 'partial' | 'available'
  /** Bytes already on the device, for 'partial' and 'downloading'. */
  downloadedBytes: number
  /** null when the device's total RAM couldn't be read. */
  fitsMemory: boolean | null
}

export interface Catalog {
  totalRamBytes: number | null
  freeDiskBytes: number | null
  models: CatalogModel[]
}

/**
 * Downloading and deleting models. Only the on-device engine has this; with
 * llama-server, models come from models.ini instead.
 */
export interface ModelStore {
  getCatalog(): Promise<Catalog>
  /** Resolves when the download finishes or is cancelled; rejects on failure. */
  downloadModel(id: string, onProgress: (doneBytes: number) => void): Promise<void>
  cancelDownload(id: string): Promise<void>
  deleteModel(id: string): Promise<void>
}

export type ChatStatus = 'idle' | 'connecting' | 'streaming' | 'error'

export const newId = (): string =>
  // crypto.randomUUID needs a secure context; localhost and tauri:// both qualify,
  // but fall back anyway so a LAN-IP dev server over plain http still works.
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`
