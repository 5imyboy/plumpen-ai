import { useDrag } from '@use-gesture/react'
import type { RefObject } from 'react'

/**
 * Drag the phone drawer open (swipe right on the chat) or shut (swipe left on
 * the drawer or the dimmed chat). The drawer follows the finger; on release
 * the CSS transition in App.css finishes the slide.
 */
export function useDrawerSwipe(
  open: boolean,
  setOpen: (open: boolean) => void,
  drawer: RefObject<HTMLElement | null>,
  scrim: RefObject<HTMLElement | null>,
) {
  useDrag(
    ({ first, last, intentional, cancel, event, movement: [mx], swipe: [flick] }) => {
      const d = drawer.current
      const s = scrim.current
      if (!d || !s) return
      if (first && !canStart(event.target, open)) return cancel()
      if (!intentional) return // a tap, or not moved far enough yet

      const width = d.offsetWidth
      const shown = Math.min(width, Math.max(0, (open ? width : 0) + mx))
      if (!last) {
        if (event.cancelable) event.preventDefault() // don't scroll the chat too
        d.style.setProperty('transition', 'none')
        s.style.setProperty('transition', 'none')
        d.style.setProperty('transform', `translateX(${shown - width}px)`)
        s.style.setProperty('opacity', String(shown / width))
        return
      }
      // Hand the position back to CSS, which animates the rest of the way.
      d.removeAttribute('style')
      s.removeAttribute('style')
      // A quick flick (1 = right, -1 = left) wins; otherwise, past halfway.
      const keepOpen = flick !== 0 ? flick > 0 : shown > width / 2
      if (keepOpen !== open) setOpen(keepOpen)
    },
    {
      target: window,
      axis: 'x', // vertical moves stay scrolls
      threshold: 10, // px before a touch counts as a drag
      // No filterTaps: on `window` it would swallow clicks all over the app.
      pointer: { touch: true }, // fingers only; a mouse has the ☰ button
      eventOptions: { passive: false }, // so preventDefault works
    },
  )
}

/** Whether a touch starting on `target` may move the drawer. */
function canStart(target: EventTarget | null, open: boolean) {
  if (!(target instanceof Element) || !matchMedia('(max-width: 720px)').matches) return false
  if (open) return target.closest('.sidebar, .scrim') !== null
  // Not from popups, text boxes, or things that scroll sideways themselves.
  return target.closest('.main') !== null && !target.closest('.sheet, input, textarea, pre, table')
}
