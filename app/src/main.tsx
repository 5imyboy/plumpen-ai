import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { closeTopPanel } from './hooks/useCloseOnBack'

// Entry point: the only module that knows about the host environment. Shell-specific
// setup (Tauri/Electron window hooks, deep links) belongs here, so App stays portable.

// Android's back button asks the page to close a panel first (MainActivity.kt).
window.plumpenBack = closeTopPanel

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
