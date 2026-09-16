import { useCallback, useEffect, useRef, useState } from 'react'
import { LlamaError, getModels, streamChat } from '../lib/llama'
import { loadConversations, saveConversations, titleFrom } from '../lib/storage'
import type { ChatStatus, Conversation, Message, ModelInfo } from '../lib/types'
import { isResident, newId } from '../lib/types'

const emptyConversation = (): Conversation => ({
  id: newId(),
  title: 'New chat',
  createdAt: Date.now(),
  updatedAt: Date.now(),
  messages: [],
})

export function useChat() {
  const [conversations, setConversations] = useState<Conversation[]>(() => {
    const stored = loadConversations()
    return stored.length ? stored : [emptyConversation()]
  })
  const [activeId, setActiveId] = useState<string>(() => conversations[0].id)
  const [status, setStatus] = useState<ChatStatus>('idle')
  const [models, setModels] = useState<ModelInfo[]>([])
  const [model, setModel] = useState<string>('')
  const [thinking, setThinking] = useState(false)

  const abortRef = useRef<AbortController | null>(null)

  const active =
    conversations.find((c) => c.id === activeId) ?? conversations[0]

  useEffect(() => {
    saveConversations(conversations)
  }, [conversations])

  // Discover models once. Drop presets that name no weights (llama-server's
  // built-in `default` is one; picking it hangs the request), then prefer a model
  // already resident so the first reply doesn't wait on a load.
  useEffect(() => {
    const ac = new AbortController()
    getModels(ac.signal)
      .then((list) => {
        const usable = list.filter((m) => m.runnable)
        setModels(usable)
        setModel((current) => {
          if (current) return current
          return usable.find(isResident)?.id ?? usable[0]?.id ?? ''
        })
      })
      .catch(() => setModels([]))
    return () => ac.abort()
  }, [])

  const patchActive = useCallback(
    (fn: (c: Conversation) => Conversation) => {
      setConversations((prev) =>
        prev.map((c) => (c.id === activeId ? fn(c) : c)),
      )
    },
    [activeId],
  )

  /** Mutate the trailing assistant message in place. */
  const patchLast = useCallback(
    (fn: (m: Message) => Message) => {
      patchActive((c) => {
        const messages = c.messages.slice()
        const i = messages.length - 1
        if (i >= 0) messages[i] = fn(messages[i])
        return { ...c, messages, updatedAt: Date.now() }
      })
    },
    [patchActive],
  )

  const send = useCallback(
    async (text: string) => {
      const prompt = text.trim()
      if (!prompt || status === 'connecting' || status === 'streaming') return
      if (!model) {
        setStatus('error')
        return
      }

      const userMsg: Message = { id: newId(), role: 'user', content: prompt }
      const assistantMsg: Message = {
        id: newId(),
        role: 'assistant',
        content: '',
        reasoning: '',
      }

      // Snapshot the history the model should see: everything so far, plus this
      // turn. Reading it from state after setState would race the update.
      const history = [...active.messages, userMsg]

      patchActive((c) => ({
        ...c,
        title: c.messages.length === 0 ? titleFrom(prompt) : c.title,
        messages: [...c.messages, userMsg, assistantMsg],
        updatedAt: Date.now(),
      }))

      const ac = new AbortController()
      abortRef.current = ac
      setStatus('connecting')

      try {
        await streamChat({
          model,
          messages: history,
          signal: ac.signal,
          thinking,
          onFirstToken: () => setStatus('streaming'),
          onContent: (d) =>
            patchLast((m) => ({ ...m, content: m.content + d })),
          onReasoning: (d) =>
            patchLast((m) => ({ ...m, reasoning: (m.reasoning ?? '') + d })),
        })
        if (ac.signal.aborted) patchLast((m) => ({ ...m, stopped: true }))
        setStatus('idle')
      } catch (e) {
        const message =
          e instanceof LlamaError
            ? e.message
            : e instanceof Error
              ? e.message
              : 'Something went wrong.'
        patchLast((m) => ({ ...m, content: message, error: true }))
        setStatus('error')
      } finally {
        abortRef.current = null
      }
    },
    [active, model, patchActive, patchLast, status, thinking],
  )

  /** Dropping the connection makes llama-server cancel generation and free the slot. */
  const stop = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  const newChat = useCallback(() => {
    const c = emptyConversation()
    setConversations((prev) => [c, ...prev])
    setActiveId(c.id)
    setStatus('idle')
  }, [])

  const deleteChat = useCallback((id: string) => {
    setConversations((prev) => {
      const next = prev.filter((c) => c.id !== id)
      const list = next.length ? next : [emptyConversation()]
      setActiveId((current) =>
        current === id ? list[0].id : current,
      )
      return list
    })
  }, [])

  const renameChat = useCallback((id: string, title: string) => {
    const clean = title.trim()
    if (!clean) return
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, title: clean } : c)),
    )
  }, [])

  return {
    conversations,
    active,
    activeId,
    setActiveId,
    status,
    models,
    model,
    setModel,
    thinking,
    setThinking,
    send,
    stop,
    newChat,
    deleteChat,
    renameChat,
  }
}
