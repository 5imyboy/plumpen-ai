import { useEffect, useRef } from 'react'

/**
 * Open panels, most recent last. Android's back button closes the top one
 * (MainActivity.kt calls `closeTopPanel` through `window.plumpenBack`).
 */
const stack: { close: () => void }[] = []

declare global {
  interface Window {
    plumpenBack?: () => boolean
  }
}

/** Closes the most recently opened panel. False if none was open. */
export function closeTopPanel(): boolean {
  const top = stack.pop()
  top?.close()
  return top !== undefined
}

/** While `open`, the back button calls `onClose` (if this is the top panel). */
export function useCloseOnBack(onClose: () => void, open = true) {
  // The latest onClose, so a re-render doesn't move the panel in the stack.
  const latest = useRef(onClose)
  useEffect(() => {
    latest.current = onClose
  })

  // add corresponding onClose to stack for every open screen
  useEffect(() => {
    if (!open) return
    const entry = { close: () => latest.current() }
    stack.push(entry)
    // cleanup, run when 'open' changes or screen disappears
    return () => {
      const i = stack.indexOf(entry)
      if (i !== -1) stack.splice(i, 1)
    }
  }, [open])
}
