import { useCallback, useEffect, useRef, useState } from 'react'
import { LlamaError, getModels, streamChat } from '../lib/inference'
import { loadConversations, saveConversations, titleFrom } from '../lib/storage'
import type { ChatStatus, Conversation, Message, ModelInfo } from '../lib/types'
import { isResident, newId } from '../lib/types'

const POLL_MS = 15_000

const emptyConversation =(): Conversation => ({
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

  // First call picks a model, later calls check if any model is loaded.
  // Drop presets that name no weights (having no weights causes 'runnable'
  // to be false), then prefer a model that's already resident.
  const refreshModels = useCallback((signal?: AbortSignal) => {
    getModels(signal)
      .then((list) => {
        const usable = list.filter((m) => m.runnable)
        setModels(usable)
        setModel((current) => {
          // Keep current unless current was deleted
          if (current && usable.some((m) => m.id === current)) return current
          return usable.find(isResident)?.id ?? usable[0]?.id ?? ''
        })
      })
      .catch(() => {
        if (!signal?.aborted) setModels([])
      })
  }, [])

  // Poll so the UI notices when the server idles a model out
  // (--sleep-idle-seconds in run.sh). Paused while the tab is hidden, 
  // catches up on return.
  useEffect(() => {
    const ac = new AbortController()
    refreshModels(ac.signal)
    const timer = setInterval(() => {
      if (!document.hidden) refreshModels(ac.signal)
    }, POLL_MS)
    const onVisible = () => {
      if (!document.hidden) refreshModels(ac.signal)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      ac.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refreshModels])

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
        model,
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
        // don't leave the UI showing it asleep until the next poll.
        refreshModels()
      }
    },
    [active, model, patchActive, patchLast, refreshModels, status, thinking],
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

  const modelStatus = models.find((m) => m.id === model)?.status
  const asleep =
    status === 'idle' &&
    (modelStatus === 'sleeping' || modelStatus === 'unloaded')

  return {
    conversations,
    active,
    activeId,
    setActiveId,
    status,
    models,
    model,
    setModel,
    asleep,
    thinking,
    setThinking,
    send,
    stop,
    newChat,
    deleteChat,
    renameChat,
    /** Re-read the model list now, e.g. after a download or delete. */
    refreshModels,
  }
}
