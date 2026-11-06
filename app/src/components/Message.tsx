import { useLayoutEffect, useRef, useState } from 'react'
import type { Message as Msg } from '../lib/types'
import { Markdown } from './Markdown'
import { ReportForm } from './ReportForm'

export function Message({
  message,
  streaming,
}: {
  message: Msg
  streaming: boolean
}) {
  if (message.role === 'user') {
    return (
      <div className="msg msg-user">
        <div className="bubble">{message.content}</div>
      </div>
    )
  }

  const hasReasoning = Boolean(message.reasoning?.trim())
  // Reasoning models emit thinking before any content. Until content starts, the
  // thinking IS the only output -- hiding it would show an empty bubble.
  const onlyReasoning = hasReasoning && !message.content.trim()

  return (
    <div className="msg msg-assistant">
      {hasReasoning && (
        <Reasoning
          text={message.reasoning ?? ''}
          live={streaming && onlyReasoning}
          defaultOpen={onlyReasoning}
        />
      )}
      {message.error ? (
        <div className="error-box">{message.content}</div>
      ) : (
        <div className="bubble">
          <Markdown>{message.content}</Markdown>
          {streaming && <span className="caret" />}
          {message.stopped && <div className="stopped-note">Stopped</div>}
        </div>
      )}
      {!streaming && !message.error && (message.content.trim() || hasReasoning) && (
        <ReportButton message={message} />
      )}
    </div>
  )
}

function ReportButton({ message }: { message: Msg }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button className="report-btn" onClick={() => setOpen(true)}>
        Report
      </button>
      {open && <ReportForm message={message} onClose={() => setOpen(false)} />}
    </>
  )
}

function Reasoning({
  text,
  live,
  defaultOpen,
}: {
  text: string
  live: boolean
  defaultOpen: boolean
}) {
  // Only the user's explicit choice is state; the rest is derived. So the block
  // follows `defaultOpen` on its own -- open while thinking is the sole output,
  // collapsing once the real answer arrives -- until someone clicks, after which
  // their choice sticks.
  const [override, setOverride] = useState<boolean | null>(null)
  const open = override ?? defaultOpen

  // Keep scroll position on the bottom of the scroll box, just like the outside 
  // thread.
  const bodyRef = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)

  useLayoutEffect(() => {
    const el = bodyRef.current
    if (el && live && pinned.current) el.scrollTop = el.scrollHeight
  }, [text, open, live])

  const onScroll = () => {
    const el = bodyRef.current
    if (el) pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
  }

  return (
    <div className={`reasoning ${open ? 'open' : ''}`}>
      <button className="reasoning-toggle" onClick={() => setOverride(!open)}>
        <span className={`chev ${open ? 'down' : ''}`}>&rsaquo;</span>
        {live ? 'Thinking' : 'Thought process'}
        {live && <span className="dots" />}
      </button>
      {open && (
        <div className="reasoning-body" ref={bodyRef} onScroll={onScroll}>
          {text}
        </div>
      )}
    </div>
  )
}
