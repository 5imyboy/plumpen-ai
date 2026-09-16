/**
 * Incremental Server-Sent Events parser.
 *
 * The transport does not respect message boundaries: a single read can deliver
 * half a frame, several frames, or a frame split mid-UTF-8-sequence. Feed every
 * chunk through one instance and it emits only whole `data:` payloads, holding
 * any trailing partial until the rest arrives.
 */
export class SSEParser {
  private buffer = ''

  /** Returns the complete `data:` payloads contained in this chunk, in order. */
  push(chunk: string): string[] {
    this.buffer += chunk
    const out: string[] = []

    // Frames are separated by a blank line. \r\n\r\n is tolerated for robustness.
    for (;;) {
      const sep = this.indexOfSeparator()
      if (sep === -1) break
      // Measure the separator before mutating the buffer.
      const len = this.buffer.startsWith('\r\n\r\n', sep) ? 4 : 2
      const raw = this.buffer.slice(0, sep)
      this.buffer = this.buffer.slice(sep + len)
      const payload = extractData(raw)
      if (payload !== null) out.push(payload)
    }
    return out
  }

  /** Any frame left unterminated at end of stream (servers often omit the final blank line). */
  flush(): string[] {
    const rest = this.buffer.trim()
    this.buffer = ''
    if (!rest) return []
    const payload = extractData(rest)
    return payload === null ? [] : [payload]
  }

  private indexOfSeparator(): number {
    const lf = this.buffer.indexOf('\n\n')
    const crlf = this.buffer.indexOf('\r\n\r\n')
    if (lf === -1) return crlf
    if (crlf === -1) return lf
    return Math.min(lf, crlf)
  }
}

/**
 * Pull the data payload out of one frame, joining multi-line `data:` fields per
 * the SSE spec. Returns null for comment/heartbeat frames with no data field.
 */
function extractData(frame: string): string | null {
  const parts: string[] = []
  for (const line of frame.split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue // ignore `event:`, `id:`, `:` comments
    parts.push(line.slice(5).replace(/^ /, '')) // exactly one optional leading space
  }
  return parts.length ? parts.join('\n') : null
}

export const DONE = '[DONE]'
