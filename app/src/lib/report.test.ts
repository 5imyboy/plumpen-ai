import { describe, expect, it } from 'vitest'
import { buildReport } from './report'
import type { Message } from './types'

const message = (extra: Partial<Message> = {}): Message => ({
  id: '1',
  role: 'assistant',
  content: 'the reply',
  model: 'Qwen',
  ...extra,
})
const env = { appVersion: '1.2.3', platform: 'android' }
const form = { category: 'other', description: ' why ', includeReply: false }

describe('buildReport', () => {
  it('leaves the reply out unless the user ticks the box', () => {
    expect(buildReport(message(), form, env)).toEqual({
      category: 'other',
      description: 'why',
      reply: null,
      model: 'Qwen',
      appVersion: '1.2.3',
      platform: 'android',
    })
  })

  it('includes the reply, or the thinking when there is no answer', () => {
    const on = { ...form, includeReply: true }
    expect(buildReport(message(), on, env).reply).toBe('the reply')
    expect(buildReport(message({ content: ' ', reasoning: 'hmm' }), on, env).reply).toBe('hmm')
  })

  it('shortens a long reply to what the worker accepts', () => {
    const on = { ...form, includeReply: true }
    expect(buildReport(message({ content: 'x'.repeat(9000) }), on, env).reply).toHaveLength(4000)
  })

  it('says when the model is not known', () => {
    expect(buildReport(message({ model: undefined }), form, env).model).toBe('unknown')
  })
})
