import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'highlight.js/styles/tokyo-night-dark.css'
import './index.css'
import App from './App.tsx'

// Entry point: the only module that knows about the host environment. Shell-specific
// setup (Tauri/Electron window hooks, deep links) belongs here, so App stays portable.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
