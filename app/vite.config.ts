import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Relative asset URLs. Required so the built bundle also works when loaded
  // from file:// or a custom protocol inside a desktop shell (Tauri/Electron).
  base: './',
  // TAURI_ENV_PLATFORM etc. are set by the Tauri CLI and let lib/ branch per
  // platform at build time.
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  // Tauri prints its own Rust output to the same terminal.
  clearScreen: false,
  server: {
    host: true, // also listen on the LAN, so a phone can reach the dev server
    strictPort: true, // tauri.conf.json's devUrl expects exactly :5173
  },
})
