import { Channel, invoke } from '@tauri-apps/api/core'
import { SAMPLING } from './sampling'
import type { Catalog, ModelInfo, ModelStore, StreamOptions } from './types'
import { LlamaError, newId } from './types'

/**
 * The on-device backend: llama.cpp running inside the app, reached through Tauri
 * commands instead of HTTP. Rust side: src-tauri/src/engine/.
 *
 * Signatures match http.ts exactly so inference.ts can swap one for the other.
 */

type ChatEvent =
  | { kind: 'reasoning'; text: string }
  | { kind: 'content'; text: string }
  | { kind: 'done' }

/** The engine lives in this process; if the app is running, so is it. */
export async function health(_signal?: AbortSignal): Promise<boolean> {
  return true
}

/** GGUF files in the app's models directory, with the same status vocabulary. */
export async function getModels(_signal?: AbortSignal): Promise<ModelInfo[]> {
  return invoke<ModelInfo[]>('list_models')
}

export async function streamChat(opts: StreamOptions): Promise<void> {
  const { model, messages, signal, thinking } = opts
  if (signal.aborted) return

  const requestId = newId()
  let sawToken = false
  let finish!: () => void
  // `invoke` can resolve before the last channel messages arrive, so completion
  // is the engine's explicit `done` event, not the promise.
  const finished = new Promise<void>((resolve) => (finish = resolve))

  const channel = new Channel<ChatEvent>()
  channel.onmessage = (e) => {
    if (e.kind === 'done') return finish()
    if (signal.aborted) return
    if (!sawToken) {
      sawToken = true
      opts.onFirstToken?.()
    }
    if (e.kind === 'reasoning') opts.onReasoning(e.text)
    else opts.onContent(e.text)
  }

  // Equivalent of dropping the HTTP connection: the engine checks this flag
  // between tokens and returns normally.
  const onAbort = () => {
    invoke('cancel', { requestId }).catch(() => {})
  }
  signal.addEventListener('abort', onAbort, { once: true })

  try {
    await invoke('chat', {
      requestId,
      model,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      thinking,
      sampling: thinking ? SAMPLING.thinking : SAMPLING.direct,
      onEvent: channel,
    })
    await finished
  } catch (e) {
    if (signal.aborted) return
    throw new LlamaError(typeof e === 'string' ? e : String(e))
  } finally {
    signal.removeEventListener('abort', onAbort)
  }
}

/** Errors from Tauri commands arrive as plain strings. */
const asError = (e: unknown) => new LlamaError(typeof e === 'string' ? e : String(e))

/** Downloading and deleting models. Rust side: src-tauri/src/engine/models.rs. */
export const modelStore: ModelStore = {
  getCatalog: () => invoke<Catalog>('model_catalog'),

  async downloadModel(id, onProgress) {
    const channel = new Channel<{ doneBytes: number; totalBytes: number }>()
    channel.onmessage = (p) => onProgress(p.doneBytes)
    try {
      await invoke('download_model', { id, onProgress: channel })
    } catch (e) {
      // cancelDownload() makes the engine stop with this; it is not a failure.
      if (e === 'cancelled') return
      throw asError(e)
    }
  },

  async cancelDownload(id) {
    await invoke('cancel_download', { id })
  },

  async deleteModel(id) {
    try {
      await invoke('delete_model', { id })
    } catch (e) {
      throw asError(e)
    }
  },
}
