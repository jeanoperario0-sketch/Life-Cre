import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import type { Plugin } from 'vite'

/** Files the shell needs to start offline. Source maps and anything outside the build are excluded. */
export function precacheList(fileNames: string[]): string[] {
  const keep = fileNames
    .filter((f) => !f.endsWith('.map') && f !== 'sw.js')
    .filter((f) => f === 'index.html' || f === 'favicon.svg' || f === 'manifest.webmanifest' || f.startsWith('assets/') || f.startsWith('icons/'))
    .map((f) => `/${f}`)
  return [...new Set(keep)].sort()
}

/**
 * Emits dist/sw.js from src/pwa/sw-template.js with the build's file list and a version derived from it,
 * so every build that changes a file installs a new cache (ADR-0015 §2).
 */
export function lifeosServiceWorker(publicFiles: () => string[]): Plugin {
  return {
    name: 'lifeos-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      // index.html is emitted by Vite's HTML plugin after this hook runs; it is always part of the shell.
      const files = precacheList([...Object.keys(bundle), ...publicFiles(), 'index.html'])
      const version = createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 12)
      const template = readFileSync(new URL('./sw-template.js', import.meta.url), 'utf8')
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template.replace("'__LIFEOS_VERSION__'", JSON.stringify(version)).replace('__LIFEOS_PRECACHE__', JSON.stringify(files)),
      })
    },
  }
}
