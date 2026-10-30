import { useCallback, useEffect, useState } from 'react'
import type { Catalog } from '../lib/inference'
import { LlamaError, modelStore } from '../lib/inference'

/** Re-read the catalog this often while a download is running without live
 * progress (e.g. the UI reloaded mid-download), so the bar still moves. */
const POLL_DOWNLOADING_MS = 2_000

const message = (e: unknown) =>
  e instanceof LlamaError || e instanceof Error ? e.message : String(e)

/**
 * The on-device model catalog plus download/delete actions.
 *
 * Lives at the App level, not inside the Models panel, so a download keeps
 * going (and keeps reporting progress) when the panel is closed.
 * `onModelsChanged` lets the chat re-read its model list afterwards.
 *
 * `available` is false with llama-server, which has no downloads.
 */
export function useModelStore(onModelsChanged: () => void) {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  /** Live bytes-downloaded per model id, from the engine's progress events. */
  const [progress, setProgress] = useState<Record<string, number>>({})
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(() => {
    modelStore
      ?.getCatalog()
      .then(setCatalog)
      .catch((e) => setError(message(e)))
  }, [])

  useEffect(refresh, [refresh])

  // A download we don't have live progress for: poll so the panel stays current.
  const untracked = catalog?.models.some(
    (m) => m.state === 'downloading' && !(m.id in progress),
  )
  useEffect(() => {
    if (!untracked) return
    const timer = setInterval(refresh, POLL_DOWNLOADING_MS)
    return () => clearInterval(timer)
  }, [untracked, refresh])

  const download = useCallback(
    async (id: string) => {
      if (!modelStore) return
      setError(null)
      setProgress((p) => ({ ...p, [id]: p[id] ?? 0 }))
      // Shows the row as downloading straight away.
      refresh()
      try {
        await modelStore.downloadModel(id, (done) =>
          setProgress((p) => ({ ...p, [id]: done })),
        )
      } catch (e) {
        setError(message(e))
      } finally {
        setProgress((p) => {
          const next = { ...p }
          delete next[id]
          return next
        })
        refresh()
        onModelsChanged()
      }
    },
    [refresh, onModelsChanged],
  )

  const cancel = useCallback((id: string) => {
    modelStore?.cancelDownload(id).catch((e) => setError(message(e)))
  }, [])

  const remove = useCallback(
    async (id: string) => {
      if (!modelStore) return
      setError(null)
      try {
        await modelStore.deleteModel(id)
      } catch (e) {
        setError(message(e))
      } finally {
        refresh()
        onModelsChanged()
      }
    },
    [refresh, onModelsChanged],
  )

  return {
    available: modelStore !== null,
    catalog,
    progress,
    error,
    clearError: () => setError(null),
    refresh,
    download,
    cancel,
    remove,
  }
}

export type ModelStoreState = ReturnType<typeof useModelStore>
