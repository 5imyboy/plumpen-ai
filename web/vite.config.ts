import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Two separate HTML pages instead of a router: /privacy.html works on any
// static host with no rewrite rules.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: 'index.html',
        privacy: 'privacy.html',
      },
    },
  },
})
