import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import PrivacyPage from './PrivacyPage.tsx'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PrivacyPage />
  </StrictMode>,
)
