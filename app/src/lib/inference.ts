import * as http from './http'
import * as llmEngine from './llmEngine'
import type { ModelStore } from './types'

/**
 * The one module the UI imports inference from.
 *
 * - Browser and desktop: http.ts, HTTP to llama-server.
 * - Android and iOS: llmEngine.ts, llama.cpp in-process via Tauri commands.
 *
 * Chosen at build time from TAURI_ENV_PLATFORM (set by the Tauri CLI).
 * VITE_BACKEND=llmEngine forces the in-process engine on desktop too, which lets
 * the mobile path be exercised on a Mac (`npm run tauri:dev:engine`).
 */
const platform = import.meta.env.TAURI_ENV_PLATFORM
const useEngine =
  platform === 'android' ||
  platform === 'ios' ||
  import.meta.env.VITE_BACKEND === 'llmEngine'

const backend = useEngine ? llmEngine : http

export const { getModels, health, streamChat } = backend

/**
 * Downloading and deleting models, or null when the backend has no such thing
 * (llama-server takes its models from models.ini).
 */
// Reports go to the same place whichever backend runs the model.
export { sendReport } from './http'
export const modelStore: ModelStore | null = useEngine ? llmEngine.modelStore : null
export { LlamaError } from './types'
export type { Catalog, CatalogModel, StreamHandlers, StreamOptions } from './types'
