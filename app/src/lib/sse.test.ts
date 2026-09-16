import { describe, expect, it } from 'vitest'
import { DONE, SSEParser } from './sse'

/** Feed a whole stream through in fixed-size slices, as the network would. */
const chunked = (text: string, size: number): string[] => {
  const p = new SSEParser()
  const out: string[] = []
  for (let i = 0; i < text.length; i += size) {
    out.push(...p.push(text.slice(i, i + size)))
  }
  out.push(...p.flush())
  return out
}

// A real capture from llama-server 0.4.1, trimmed.
const STREAM =
  'data: {"choices":[{"delta":{"reasoning_content":"Think"}}]}\n\n' +
  'data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n' +
  'data: {"choices":[{"delta":{"content":" there"}}]}\n\n' +
  'data: [DONE]\n\n'

describe('SSEParser', () => {
  it('parses whole frames', () => {
    expect(new SSEParser().push(STREAM)).toHaveLength(4)
  })

  it('is invariant to chunk boundaries', () => {
    // 1-char slices split every frame mid-JSON; the result must be identical.
    const whole = new SSEParser().push(STREAM)
    for (const size of [1, 2, 7, 13, 64, 1000]) {
      expect(chunked(STREAM, size)).toEqual(whole)
    }
  })

  it('withholds an incomplete frame until the rest arrives', () => {
    const p = new SSEParser()
    expect(p.push('data: {"a":')).toEqual([])
    expect(p.push('1}')).toEqual([])
    expect(p.push('\n\n')).toEqual(['{"a":1}'])
  })

  it('recognises the terminal frame', () => {
    expect(new SSEParser().push(STREAM).at(-1)).toBe(DONE)
  })

  it('ignores comments and non-data fields', () => {
    const p = new SSEParser()
    expect(p.push(': keep-alive\n\nevent: ping\n\ndata: x\n\n')).toEqual(['x'])
  })

  it('joins multi-line data fields', () => {
    expect(new SSEParser().push('data: a\ndata: b\n\n')).toEqual(['a\nb'])
  })

  it('handles CRLF separators', () => {
    expect(new SSEParser().push('data: a\r\n\r\ndata: b\r\n\r\n')).toEqual([
      'a',
      'b',
    ])
  })

  it('flushes a frame left unterminated at end of stream', () => {
    const p = new SSEParser()
    expect(p.push('data: tail')).toEqual([])
    expect(p.flush()).toEqual(['tail'])
  })

  it('strips exactly one leading space, preserving further indentation', () => {
    expect(new SSEParser().push('data:  two\n\n')).toEqual([' two'])
  })
})
