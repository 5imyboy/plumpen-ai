/**
 * IMPORTANT: THESE ARE QUEN3.5-2B SPECIFIC VALUES
 * source: https://huggingface.co/Qwen/Qwen3.5-2B
 * Sent per request because the two modes want different values.
 *
 * Shared by every inference backend so the HTTP server and the on-device engine
 * sample identically.
 */
export const SAMPLING = {
  thinking: { temperature: 1.0, top_p: 0.95, top_k: 20, min_p: 0, presence_penalty: 1.5 },
  direct: { temperature: 1.0, top_p: 1.0, top_k: 20, min_p: 0, presence_penalty: 2.0 },
}
