import { SAMPLING } from './sampling'
import { DONE, SSEParser } from './sse'
import type { ModelInfo, Report, StreamOptions } from './types'
import { LlamaError } from './types'

/**
 * Every network call Plumpen makes lives in this file.
 *
 * The target is a local llama-server, plus `sendReport` at the bottom, the one
 * call that goes online and only when the user sends a report. "OpenAI-compatible" here describes only
 * the wire format (paths, JSON field names, SSE framing) -- the server implements
 * that dialect itself on localhost. Chats never leave the loopback interface.
 *
 * Because the dialect is standard, pointing BASE_URL at Ollama / vLLM / LM Studio
 * works without touching anything else.
 */
export const BASE_URL: string =
  import.meta.env.VITE_LLAMA_URL?.replace(/\/$/, '') ?? 'http://localhost:8080'

/** In the desktop app the server is ours to start; in the browser it is the user's. */
const UNREACHABLE = import.meta.env.TAURI_ENV_PLATFORM
  ? `Can't reach llama-server at ${BASE_URL}. Is llama.cpp installed? (brew install llama.cpp)`
  : `Can't reach llama-server at ${BASE_URL}. Is it running? Start it with ./run.sh`

async function getJSON<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${BASE_URL}${path}`, { signal })
  } catch {
    throw new LlamaError(UNREACHABLE)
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
    throw new LlamaError(UNREACHABLE)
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

/** worker/ in this repo. Override with VITE_REPORT_URL to test against `wrangler dev`. */
const REPORT_URL: string =
  import.meta.env.VITE_REPORT_URL?.replace(/\/$/, '') ?? 'https://reports.plumpen.app'

export async function sendReport(report: Report): Promise<void> {
  let res: Response
  try {
    res = await fetch(REPORT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report),
    })
  } catch {
    throw new LlamaError("Couldn't send the report. Check your internet connection and try again.")
  }
  if (!res.ok) {
    throw new LlamaError(
      res.status === 429
        ? 'Too many reports are being sent right now. Please try again in a minute.'
        : "Couldn't send the report. Please try again later.",
    )
  }
}
