/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// In development the browser talks only to Vite (localhost:5173); Vite forwards
// /api/* to the FastAPI server, so no CORS setup is needed locally.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // The app ships as one bundle (react-markdown and the Prism grammars are most of it), plus
    // Mermaid's chunks, which load only when a diagram is shown.
    chunkSizeWarningLimit: 1000,
  },
  server: {
    proxy: {
      '/api': 'http://localhost:8000',
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    css: false,
  },
})
