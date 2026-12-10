import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import type { Plugin } from 'vite'

/**
 * Files the app needs to open offline, as paths relative to sw.js, so one build works under any base path
 * (`/` or `/life-os-app/`). Source maps, the worker itself and version.json (always fetched fresh) are excluded.
 */
export function precacheList(fileNames: string[]): string[] {
  const keep = fileNames
    .map((f) => f.replace(/^\/+/, ''))
    .filter((f) => !f.endsWith('.map') && f !== 'sw.js' && f !== 'version.json')
    .filter((f) => f === 'index.html' || f === 'favicon.svg' || f === 'manifest.webmanifest' || f.startsWith('assets/') || f.startsWith('icons/'))
  return [...new Set(keep)].sort()
}

export interface BuildInfo {
  /** package.json version. */
  version: string
  /** Short git commit the build was made from, or "dev". */
  build: string
}

/**
 * Emits dist/sw.js from src/pwa/sw-template.js with the build's file list and a version derived from it,
 * so every build that changes a file installs a new cache (ADR-0015 §2), and dist/version.json, which
 * Settings → App fetches to see whether a newer version is published.
 */
export function lifeosServiceWorker(publicFiles: () => string[], info: BuildInfo): Plugin {
  return {
    name: 'lifeos-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      // index.html is emitted by Vite's HTML plugin after this hook runs; it is always part of the shell.
      const files = precacheList([...Object.keys(bundle), ...publicFiles(), 'index.html'])
      const version = createHash('sha256').update([info.version, info.build, ...files].join('\n')).digest('hex').slice(0, 12)
      const template = readFileSync(path.join(import.meta.dirname, 'sw-template.js'), 'utf8')
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template.replace("'__LIFEOS_VERSION__'", JSON.stringify(version)).replace('__LIFEOS_PRECACHE__', JSON.stringify(files)),
      })
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: info.version, build: info.build }) })
    },
  }
}

/**
 * The page's Content Security Policy: the app may load and talk to its own files only, so no member data
 * can leave the device. Production builds only: Vite's development server relies on inline scripts.
 */
export const CONTENT_SECURITY_POLICY =
  "default-src 'self'; connect-src 'self'; img-src 'self' blob: data:; worker-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'"

export function lifeosCsp(): Plugin {
  return {
    name: 'lifeos-csp',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY }, injectTo: 'head-prepend' },
    ],
  }
}
