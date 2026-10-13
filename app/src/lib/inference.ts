/**
 * The one module the UI imports inference from.
 *
 * Today the only backend is llama.ts, which talks HTTP to llama-server (browser
 * and desktop). The on-device mobile engine (native.ts) will be selected here at
 * build time from TAURI_ENV_PLATFORM, behind these same signatures, so nothing
 * above this file needs to know which one is running.
 */
export { getModels, health, streamChat } from './llama'
export { LlamaError } from './types'
export type { StreamHandlers, StreamOptions } from './types'
