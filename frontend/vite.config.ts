import { readdirSync } from 'node:fs'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { lifeosServiceWorker } from './src/pwa/vite-plugin.ts'

/** Files copied from public/ into the build, as paths relative to public/. */
const publicFiles = () =>
  readdirSync(path.resolve(import.meta.dirname, 'public'), { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => path.relative(path.resolve(import.meta.dirname, 'public'), path.join(d.parentPath, d.name)).split(path.sep).join('/'))

export default defineConfig({
  plugins: [react(), tailwindcss(), lifeosServiceWorker(publicFiles)],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  worker: { format: 'es' },
  server: {
    // Same-origin API in development: proxy to the Laravel backend (ADR-0003).
    proxy: {
      '/api': { target: process.env.LIFEOS_API_ORIGIN ?? 'http://localhost:8000', changeOrigin: false },
      '/sanctum': { target: process.env.LIFEOS_API_ORIGIN ?? 'http://localhost:8000', changeOrigin: false },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
})
