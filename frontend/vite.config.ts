import { execSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { lifeosCsp, lifeosServiceWorker } from './src/pwa/vite-plugin.ts'

/** Files copied from public/ into the build, as paths relative to public/. */
const publicFiles = () =>
  readdirSync(path.resolve(import.meta.dirname, 'public'), { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => path.relative(path.resolve(import.meta.dirname, 'public'), path.join(d.parentPath, d.name)).split(path.sep).join('/'))

/** The app's version from package.json; written into backup headers (and read by later tasks). */
const appVersion = (JSON.parse(readFileSync(path.resolve(import.meta.dirname, 'package.json'), 'utf8')) as { version: string }).version

/** The short git commit being built, shown in Settings → App and written to version.json; "dev" without git. */
const appBuild = (() => {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: import.meta.dirname, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || 'dev'
  } catch {
    return 'dev'
  }
})()

/**
 * The published build lives under a sub-path (LIFEOS_BASE=/life-os-app/); development and tests use the root.
 * Git Bash on Windows rewrites "/life-os-app/" into a Windows path; refuse it rather than ship broken URLs.
 */
const base = process.env.LIFEOS_BASE ?? '/'
if (!/^\/([\w.-]+\/)*$/.test(base)) {
  throw new Error(`LIFEOS_BASE must be a URL path like /life-os-app/, got "${base}". In Git Bash, set MSYS_NO_PATHCONV=1.`)
}

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(appVersion), __APP_BUILD__: JSON.stringify(appBuild) },
  plugins: [react(), tailwindcss(), lifeosServiceWorker(publicFiles, { version: appVersion, build: appBuild }), lifeosCsp()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  worker: { format: 'es' },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
})
