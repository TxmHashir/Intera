import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
// In dev we proxy /api and /files to the Express backend so the SPA talks to it
// same-origin — cookies are first-party and there is no CORS dance. In
// production, set VITE_API_URL (or serve both behind one origin).
export default defineConfig({
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1500 }, // three.js is large; fine for this project
  server: {
    proxy: {
      '/api': { target: 'http://localhost:4000', changeOrigin: true },
      '/files': { target: 'http://localhost:4000', changeOrigin: true },
    },
  },
})
