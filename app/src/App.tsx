import { useState } from 'react'
import './App.css'
import { Composer } from './components/Composer'
import { MessageList } from './components/MessageList'
import { ModelManager } from './components/ModelManager'
import { Sidebar } from './components/Sidebar'
import { useChat } from './hooks/useChat'
import { useModelStore } from './hooks/useModelStore'
import { isResident } from './lib/types'

export default function App() {
  const chat = useChat()
  const models = useModelStore(chat.refreshModels)
  const [navOpen, setNavOpen] = useState(false)
  const [modelsOpen, setModelsOpen] = useState(false)
  const [firstRunDismissed, setFirstRunDismissed] = useState(false)

  // First run: nothing to chat with until a model is downloaded,
  // so the Models panel shows by itself until closed once.
  const noneInstalled =
    models.catalog !== null &&
    !models.catalog.models.some((m) => m.state === 'downloaded') &&
    chat.models.length === 0
  const showModels = modelsOpen || (noneInstalled && !firstRunDismissed)
  const closeModels = () => {
    setModelsOpen(false)
    setFirstRunDismissed(true)
  }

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
        onOpen={() => setNavOpen(true)}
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

          {models.available && (
            <button
              className="btn ghost"
              onClick={() => {
                models.refresh()
                setModelsOpen(true)
              }}
            >
              Models
            </button>
          )}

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
            {chat.thinking && (
              <span className="think-warn" title="Small models may never stop">
                may not stop
              </span>
            )}
          </label>
        </header>

        <MessageList
          messages={chat.active.messages}
          status={chat.status}
          asleep={chat.asleep}
        />

        <Composer
          status={chat.status}
          onSend={chat.send}
          onStop={chat.stop}
          disabled={chat.models.length === 0}
        />
      </main>

      {showModels && (
        <ModelManager
          store={models}
          currentModel={chat.model}
          onUse={(id) => {
            chat.setModel(id)
            closeModels()
          }}
          onClose={closeModels}
        />
      )}
    </div>
  )
}
