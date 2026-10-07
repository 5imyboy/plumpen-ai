import { useEffect, useLayoutEffect, useRef } from 'react'
import type { ChatStatus, Message as Msg } from '../lib/types'
import { Message } from './Message'
import mascot from '../assets/MascotDefault.png'
import sleepingImg from '../assets/MascotSleeping.png'
import speakingImg from '../assets/MascotSpeaking.png'
import thinkingImg from '../assets/MascotThinking.png'

export function MessageList({
  messages,
  status,
  asleep,
}: {
  messages: Msg[]
  status: ChatStatus
  asleep: boolean
}) {
  const scrollRef = useRef<HTMLDivElement>(null)

  // Autoscroll follows new messages, but stops when the user scrolls up to read
  // something. Use 'pinned' to track when to keep scroll position on the bottom.
  const pinned = useRef(true)
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onScroll = () => {
      const gap = el.scrollHeight - el.scrollTop - el.clientHeight
      pinned.current = gap < 80
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [])

  // Keeps scroll position on the bottom of the page when pinned = true. 
  // Layout Effect runs before the browser paints, so scroll position doesn't 
  // awkwardly jump on every new generated line.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el && pinned.current) el.scrollTop = el.scrollHeight
  })

  // While connecting, the trailing assistant message is still empty. Suppress it
  // so the "loading model" notice stands alone instead of sitting under a blank bubble.
  const last = messages[messages.length - 1]
  const visible =
    status === 'connecting' &&
    last?.role === 'assistant' &&
    !last.content &&
    !last.reasoning
      ? messages.slice(0, -1)
      : messages

  const lastIndex = visible.length - 1
  // The bird thinks from user message until the first word of the answer,
  // then talks as it streams.
  const generating = status === 'connecting' || status === 'streaming'
  const speaking = generating && !!last.content
  const thinking = generating && !speaking

  return (
    <div className="messages" ref={scrollRef}>
      <div className="messages-inner">
        {visible.length === 0 && status === 'idle' && <Empty />}
        {visible.map((m, i) => (
          <Message
            key={m.id}
            message={m}
            streaming={
              i === lastIndex &&
              m.role === 'assistant' &&
              (status === 'streaming' || status === 'connecting')
            }
          />
        ))}
        {status === 'connecting' && <Connecting />}
        {visible.length > 0 && (
          <div className="thread-mascot">
            <span
              className={`thread-mascot-crop${speaking ? ' speaking' : ''}`}
            >
              <img src={asleep ? sleepingImg : thinking ? thinkingImg : mascot} alt="" />
              {speaking && <img src={speakingImg} alt="" />}
            </span>
            {asleep && (
              <span className="zzz" aria-hidden="true">
                {[0, 1, 2].map((n) => (
                  <i key={n} style={{ '--i': n } as React.CSSProperties}>
                    z
                  </i>
                ))}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function Connecting() {
  return (
    <div className="connecting">
      <span className="spinner" />
      Loading model&hellip; the first run downloads weights, so this can take a while.
    </div>
  )
}

function Empty() {
  return (
    <div className="empty">
      <img className="empty-mascot" src={mascot} alt="" />
      <h1>Plumpen</h1>
      <p>A local chat UI for llama-server. Nothing leaves this machine.</p>
    </div>
  )
}
