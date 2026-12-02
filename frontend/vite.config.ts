import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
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
