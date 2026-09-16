import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Relative asset URLs. Required so the built bundle also works when loaded
  // from file:// or a custom protocol inside a desktop shell (Tauri/Electron).
  base: './',
  server: {
    host: true, // also listen on the LAN, so a phone can reach the dev server
  },
})
