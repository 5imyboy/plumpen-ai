import * as http from './http'
import * as llmEngine from './llmEngine'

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
export { LlamaError } from './types'
export type { StreamHandlers, StreamOptions } from './types'
