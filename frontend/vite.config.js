import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * mindar-three compatibility shim.
 *
 * mind-ar@1.2.5's Three build imports `sRGBEncoding` from "three", a symbol
 * three removed in r162. This project runs three r187 (required by
 * @react-three/fiber@9 / drei@10 and the existing Room Studio / try-on), so we
 * keep three at 187 and instead neutralise that one import at bundle time:
 * drop `sRGBEncoding` from the import and define a harmless local stand-in. The
 * old value was only ever assigned to the deprecated `renderer.outputEncoding`
 * (a no-op on r187); we set `renderer.outputColorSpace = 'srgb'` ourselves in
 * the Heart AR engine. Keeping the fix here (not in node_modules) means it
 * survives reinstalls and the Windows `--ignore-scripts` install mind-ar needs.
 */
function mindarThreeCompat() {
  return {
    name: 'mindar-three-srgbencoding-compat',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('mindar-image-three.prod.js')) return null
      const m = code.match(/sRGBEncoding as (\w+)/)
      if (!m) return null
      const alias = m[1]
      // Drop `sRGBEncoding as X` from the "three" import, then declare X right
      // after that import so any later reference (in a method) resolves.
      const importRe = /(import\s*\{[^}]*\}\s*from\s*"three";)/
      const patched = code
        .replace(/,?\s*sRGBEncoding as \w+/, '')
        .replace(importRe, `$1\nconst ${alias} = 3001; // sRGBEncoding shim (three r187)`)
      return { code: patched, map: null }
    },
  }
}

// https://vite.dev/config/
// In dev we proxy /api and /files to the Express backend so the SPA talks to it
// same-origin — cookies are first-party and there is no CORS dance. In
// production, set VITE_API_URL (or serve both behind one origin).
export default defineConfig({
  plugins: [mindarThreeCompat(), react()],
  // One copy of three only — mind-ar's Three build imports bare "three", which
  // must resolve to the same instance the rest of the app uses.
  resolve: { dedupe: ['three'] },
  // Keep mind-ar out of esbuild pre-bundling so our transform (above) runs on it
  // in dev too — otherwise esbuild would hit the removed `sRGBEncoding` first.
  optimizeDeps: { exclude: ['mind-ar'] },
  build: { chunkSizeWarningLimit: 1500 }, // three.js is large; fine for this project
  server: {
    // host: true → listen on the LAN so a phone on the same Wi-Fi can reach it.
    // allowedHosts: true → accept tunnel hostnames (ngrok/cloudflared) in dev.
    host: true,
    allowedHosts: true,
    proxy: {
      '/api': { target: 'http://localhost:4000', changeOrigin: true },
      '/files': { target: 'http://localhost:4000', changeOrigin: true },
    },
  },
})
