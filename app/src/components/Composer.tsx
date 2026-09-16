import { useEffect, useRef, useState } from 'react'
import type { ChatStatus } from '../lib/types'

export function Composer({
  status,
  onSend,
  onStop,
  disabled,
}: {
  status: ChatStatus
  onSend: (text: string) => void
  onStop: () => void
  disabled: boolean
}) {
  const [text, setText] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)
  const busy = status === 'connecting' || status === 'streaming'

  // Grow with the content, up to a cap, then scroll.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`
  }, [text])

  const submit = () => {
    if (busy || !text.trim()) return
    onSend(text)
    setText('')
  }

  return (
    <div className="composer">
      <div className="composer-inner">
        <textarea
          ref={ref}
          value={text}
          rows={1}
          placeholder={disabled ? 'No model available' : 'Send a message...'}
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends; Shift+Enter inserts a newline.
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              submit()
            }
          }}
        />
        {busy ? (
          <button className="btn stop" onClick={onStop} title="Stop generating">
            <span className="square" />
            Stop
          </button>
        ) : (
          <button
            className="btn send"
            onClick={submit}
            disabled={disabled || !text.trim()}
            title="Send"
          >
            Send
          </button>
        )}
      </div>
      <div className="composer-hint">
        Enter to send &middot; Shift+Enter for a new line
      </div>
    </div>
  )
}
