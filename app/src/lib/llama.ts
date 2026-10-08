import { DONE, SSEParser } from './sse'
import type { Message, ModelInfo } from './types'

/**
 * Every network call Plumpen makes lives in this file.
 *
 * The target is a local llama-server. "OpenAI-compatible" here describes only
 * the wire format (paths, JSON field names, SSE framing) -- the server implements
 * that dialect itself on localhost. Nothing leaves the loopback interface.
 *
 * Because the dialect is standard, pointing BASE_URL at Ollama / vLLM / LM Studio
 * works without touching anything else.
 */
export const BASE_URL: string =
  import.meta.env.VITE_LLAMA_URL?.replace(/\/$/, '') ?? 'http://localhost:8080'

export class LlamaError extends Error {}

async function getJSON<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${BASE_URL}${path}`, { signal })
  } catch {
    throw new LlamaError(
      `Can't reach llama-server at ${BASE_URL}. Is it running? Start it with ./run.sh`,
    )
  }
  if (!res.ok) throw new LlamaError(`${path} returned ${res.status} ${res.statusText}`)
  return res.json() as Promise<T>
}

export async function health(signal?: AbortSignal): Promise<boolean> {
  try {
    const r = await getJSON<{ status: string }>('/health', signal)
    return r.status === 'ok'
  } catch {
    return false
  }
}

/** Flags that tell llama-server which weights to run. */
const MODEL_SOURCE_FLAGS = ['--hf-repo', '-hf', '--model', '-m']

/**
 * GET /v1/models. llama-server's router adds a per-model `status` object beyond
 * the OpenAI schema, carrying both residency and the argv it would launch with.
 */
export async function getModels(signal?: AbortSignal): Promise<ModelInfo[]> {
  const body = await getJSON<{
    data: Array<{ id: string; status?: { value?: string; args?: string[] } }>
  }>('/v1/models', signal)

  return body.data.map((m) => {
    const args = m.status?.args ?? []
    return {
      id: m.id,
      status: m.status?.value ?? 'unknown',
      runnable: args.some((a) => MODEL_SOURCE_FLAGS.includes(a)),
    }
  })
}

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

/**
 * IMPORTANT: THESE ARE QUEN3.5-2B SPECIFIC VALUES
 * source: https://huggingface.co/Qwen/Qwen3.5-2B
 * Sent per request because the two modes want different values.
 */
const SAMPLING = {
  thinking: { temperature: 1.0, top_p: 0.95, top_k: 20, min_p: 0, presence_penalty: 1.5 },
  direct: { temperature: 1.0, top_p: 1.0, top_k: 20, min_p: 0, presence_penalty: 2.0 },
}

interface ChunkDelta {
  content?: string | null
  reasoning_content?: string | null
}

export async function streamChat(opts: StreamOptions): Promise<void> {
  const { model, messages, signal, thinking } = opts

  const payload: Record<string, unknown> = {
    model,
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
    stream: true,
    ...(thinking ? SAMPLING.thinking : SAMPLING.direct),
  }
  // Verified against llama-server 0.4.1: this is the switch that works per-request.
  if (!thinking) payload.chat_template_kwargs = { enable_thinking: false }

  let res: Response
  try {
    res = await fetch(`${BASE_URL}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    })
  } catch {
    if (signal.aborted) return
    throw new LlamaError(
      `Can't reach llama-server at ${BASE_URL}. Is it running? Start it with ./run.sh`,
    )
  }

  if (!res.ok) {
    throw new LlamaError(await describeFailure(res))
  }
  if (!res.body) throw new LlamaError('Response had no body to stream.')

  const reader = res.body.getReader()
  // stream:true keeps multi-byte characters intact across chunk boundaries.
  const decoder = new TextDecoder()
  const parser = new SSEParser()
  let sawToken = false

  const handle = (payloads: string[]): boolean => {
    for (const raw of payloads) {
      if (raw === DONE) return true
      let delta: ChunkDelta | undefined
      try {
        delta = JSON.parse(raw)?.choices?.[0]?.delta
      } catch {
        continue // ignore a frame we can't parse rather than killing the stream
      }
      if (!delta) continue

      if (!sawToken && (delta.content || delta.reasoning_content)) {
        sawToken = true
        opts.onFirstToken?.()
      }
      if (delta.reasoning_content) opts.onReasoning(delta.reasoning_content)
      if (delta.content) opts.onContent(delta.content)
    }
    return false
  }

  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (handle(parser.push(decoder.decode(value, { stream: true })))) return
    }
    handle(parser.flush())
  } catch (e) {
    // An abort surfaces here as an exception; it is a normal stop, not a failure.
    if (signal.aborted) return
    throw e
  } finally {
    reader.cancel().catch(() => {})
  }
}

/** llama-server reports errors as JSON; fall back to status text if it isn't. */
async function describeFailure(res: Response): Promise<string> {
  try {
    const body = await res.json()
    const msg = body?.error?.message ?? body?.message
    if (typeof msg === 'string' && msg) return msg
  } catch {
    /* not JSON */
  }
  return `llama-server returned ${res.status} ${res.statusText}`
}
