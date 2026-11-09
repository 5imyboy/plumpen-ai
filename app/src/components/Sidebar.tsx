import { useRef, useState } from 'react'
import { useCloseOnBack } from '../hooks/useCloseOnBack'
import { useDrawerSwipe } from '../hooks/useDrawerSwipe'
import type { Conversation } from '../lib/types'

export function Sidebar({
  conversations,
  activeId,
  onSelect,
  onNew,
  onDelete,
  onRename,
  open,
  onOpen,
  onClose,
}: {
  conversations: Conversation[]
  activeId: string
  onSelect: (id: string) => void
  onNew: () => void
  onDelete: (id: string) => void
  onRename: (id: string, title: string) => void
  open: boolean
  onOpen: () => void
  onClose: () => void
}) {
  // `open` is only ever set on narrow screens, where the sidebar is a drawer.
  useCloseOnBack(onClose, open)
  const drawer = useRef<HTMLElement>(null)
  const scrim = useRef<HTMLDivElement>(null)
  useDrawerSwipe(open, (o) => (o ? onOpen() : onClose()), drawer, scrim)
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')

  const commit = () => {
    if (editing) onRename(editing, draft)
    setEditing(null)
  }

  return (
    <>
      {/* Always rendered (hidden by CSS) so it can fade in step with a swipe. */}
      <div ref={scrim} className={`scrim ${open ? 'open' : ''}`} onClick={onClose} />
      <aside ref={drawer} className={`sidebar ${open ? 'open' : ''}`}>
        <div className="sidebar-head">
          <span className="brand">Plumpen</span>
          <button className="btn ghost" onClick={onNew}>
            + New
          </button>
        </div>
        <nav className="chat-list">
          {conversations.map((c) => (
            <div
              key={c.id}
              className={`chat-item ${c.id === activeId ? 'active' : ''}`}
              onClick={() => {
                onSelect(c.id)
                onClose()
              }}
            >
              {editing === c.id ? (
                <input
                  className="rename"
                  autoFocus
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onBlur={commit}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commit()
                    if (e.key === 'Escape') setEditing(null)
                  }}
                  onClick={(e) => e.stopPropagation()}
                />
              ) : (
                <>
                  <span className="chat-title">{c.title}</span>
                  <span className="chat-actions">
                    <button
                      title="Rename"
                      onClick={(e) => {
                        e.stopPropagation()
                        setEditing(c.id)
                        setDraft(c.title)
                      }}
                    >
                      &#9998;
                    </button>
                    <button
                      title="Delete"
                      onClick={(e) => {
                        e.stopPropagation()
                        onDelete(c.id)
                      }}
                    >
                      &times;
                    </button>
                  </span>
                </>
              )}
            </div>
          ))}
        </nav>
      </aside>
    </>
  )
}
