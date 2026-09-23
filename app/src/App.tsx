import { useState } from 'react'
import './App.css'
import { Composer } from './components/Composer'
import { MessageList } from './components/MessageList'
import { Sidebar } from './components/Sidebar'
import { useChat } from './hooks/useChat'
import { isResident } from './lib/types'

export default function App() {
  const chat = useChat()
  const [navOpen, setNavOpen] = useState(false)

  return (
    <div className="app">
      <Sidebar
        conversations={chat.conversations}
        activeId={chat.activeId}
        onSelect={chat.setActiveId}
        onNew={chat.newChat}
        onDelete={chat.deleteChat}
        onRename={chat.renameChat}
        open={navOpen}
        onClose={() => setNavOpen(false)}
      />

      <main className="main">
        <header className="topbar">
          <button
            className="btn ghost menu"
            onClick={() => setNavOpen(true)}
            title="Conversations"
          >
            &#9776;
          </button>

          <select
            className="model-select"
            value={chat.model}
            onChange={(e) => chat.setModel(e.target.value)}
            disabled={chat.models.length === 0}
          >
            {chat.models.length === 0 && <option>No models found</option>}
            {chat.models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id}
                {isResident(m) ? ' (ready)' : ''}
              </option>
            ))}
          </select>

          <label
            className="think-toggle"
            title="Let the model think before answering"
          >
            <input
              type="checkbox"
              checked={chat.thinking}
              onChange={(e) => chat.setThinking(e.target.checked)}
            />
            Thinking
            {/* Surfaced only while enabled, and visibly rather than as a
                tooltip: small models can reason without ever terminating,
                and a hover title never renders on touch. */}
            {chat.thinking && (
              <span className="think-warn" title="Small models may never stop">
                may not stop
              </span>
            )}
          </label>
        </header>

        <MessageList messages={chat.active.messages} status={chat.status} />

        <Composer
          status={chat.status}
          onSend={chat.send}
          onStop={chat.stop}
          disabled={chat.models.length === 0}
        />
      </main>
    </div>
  )
}
