import { useSyncExternalStore } from 'react'
import { APP_BUILD, APP_VERSION } from '@/lib/app-version'

/**
 * Service worker registration, update flow and install prompt (ADR-0015, 05-pwa-and-capacitor.md §2).
 * Production web builds only: development, tests and the Capacitor shells never register a worker.
 */

/** Chromium's install prompt event (PL-05: other browsers never fire it). */
export interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface PwaState {
  updateReady: boolean
  installPrompt: InstallPromptEvent | null
}

let state: PwaState = { updateReady: false, installPrompt: null }
let waiting: ServiceWorker | null = null
/** The parts of a registration the update check uses (a stand-in in tests). */
type Registration = Pick<ServiceWorkerRegistration, 'installing' | 'waiting' | 'update'>
let registration: Registration | null = null
const listeners = new Set<() => void>()

function set(next: Partial<PwaState>) {
  state = { ...state, ...next }
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function usePwa(): PwaState {
  return useSyncExternalStore(subscribe, () => state, () => state)
}

/** Test hooks: the browser APIs below are not available in jsdom. */
export const pwaTesting = {
  set,
  setRegistration: (next: { installing: unknown; waiting: unknown; update: () => Promise<unknown> }) => {
    registration = next as unknown as Registration
  },
  reset: () => {
    waiting = null
    registration = null
    set({ updateReady: false, installPrompt: null })
  },
}

/** A downloaded new version: offer it through the update banner. The first install has no controller and needs no reload. */
function offer(worker: ServiceWorker | null) {
  if (worker && navigator.serviceWorker?.controller) {
    waiting = worker
    set({ updateReady: true })
  }
}

export function isNativeShell(): boolean {
  const cap = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
  return cap?.isNativePlatform?.() === true
}

/** iOS Safari has no install prompt; members add the app from the Share menu (PL-04). */
export function needsManualInstall(nav: Navigator = navigator, standalone = isStandalone()): boolean {
  const ios = /iPhone|iPad|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1)
  return ios && !standalone
}

export function isStandalone(): boolean {
  return window.matchMedia?.('(display-mode: standalone)').matches === true
    || (navigator as { standalone?: boolean }).standalone === true
}

export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const event = state.installPrompt
  if (!event) return 'unavailable'
  set({ installPrompt: null })
  await event.prompt()
  return (await event.userChoice).outcome
}

/** "Reload" in the update banner: activate the waiting worker, then reload once it controls the page. */
export function applyUpdate() {
  if (!waiting) {
    window.location.reload()
    return
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true })
  waiting.postMessage({ type: 'SKIP_WAITING' })
}

export type UpdateCheck = 'available' | 'downloading' | 'current' | 'offline' | 'error'

/** How long "Check for updates" waits for a new version that is downloading before saying so. */
const DOWNLOAD_WAIT_MS = 30_000

/** Resolves once `worker` has finished installing ('installed'), fails ('redundant') or `ms` pass ('timeout'). */
function settled(worker: ServiceWorker, ms: number): Promise<'installed' | 'redundant' | 'timeout'> {
  return new Promise((resolve) => {
    const done = (result: 'installed' | 'redundant' | 'timeout') => {
      clearTimeout(timer)
      worker.removeEventListener('statechange', check)
      resolve(result)
    }
    const check = () => {
      if (worker.state === 'redundant') done('redundant')
      else if (worker.state !== 'installing' && worker.state !== 'parsed') done('installed')
    }
    const timer = setTimeout(() => done('timeout'), ms)
    worker.addEventListener('statechange', check)
    check()
  })
}

/** The registration, or the one controlling this page when registerPwa has not got it yet. */
async function knownRegistration(): Promise<Registration | null> {
  if (registration) return registration
  const found = await navigator.serviceWorker?.getRegistration?.(import.meta.env.BASE_URL).catch(() => undefined)
  if (found) registration = found
  return registration
}

/**
 * Asks for the newest version and waits up to `waitMs` for it to download. 'installed': it is ready and offered to
 * applyUpdate. 'none': no service worker controls this page, so a plain reload loads the newest version.
 */
async function downloadUpdate(waitMs: number): Promise<'installed' | 'downloading' | 'error' | 'none'> {
  const reg = await knownRegistration()
  if (!reg) return navigator.serviceWorker?.controller ? 'downloading' : 'none'
  if (reg.waiting) {
    offer(reg.waiting)
    return 'installed'
  }
  try {
    await reg.update()
  } catch {
    return 'error'
  }
  const found = reg.waiting ?? reg.installing
  if (!found) return 'downloading'
  const result = found === reg.waiting ? 'installed' : await settled(found, waitMs)
  if (result === 'redundant') return 'error'
  if (result === 'timeout') return 'downloading'
  offer(reg.waiting ?? found)
  return 'installed'
}

/**
 * Settings → App "Check for updates". Fetches only `${BASE_URL}version.json`, never from a cache; nothing about the
 * member is sent. 'available' means a new version has downloaded and Reload switches to it; 'downloading' means one is
 * published but not here yet. Without a service worker (unsupported browser) a reload loads the new version directly.
 */
export async function checkForUpdate(waitMs = DOWNLOAD_WAIT_MS): Promise<UpdateCheck> {
  let published: { version?: unknown; build?: unknown }
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}version.json`, { cache: 'no-store' })
    if (!response.ok) return 'error'
    published = (await response.json()) as typeof published
  } catch (error) {
    return error instanceof SyntaxError ? 'error' : 'offline'
  }
  if (state.updateReady) return 'available'
  const differs = published.version !== APP_VERSION || (typeof published.build === 'string' && published.build !== APP_BUILD)
  if (!differs) return 'current'
  const result = await downloadUpdate(waitMs)
  return result === 'installed' || result === 'none' ? 'available' : result
}

/**
 * "Reload" when the data is from a newer Life OS. A plain reload would open the cached older version again
 * (cache-first), so this activates the newer version: the one already downloaded, or one fetched now.
 */
export async function reloadToNewestVersion(waitMs = DOWNLOAD_WAIT_MS): Promise<'reloading' | 'downloading' | 'error'> {
  if (!waiting) {
    const result = await downloadUpdate(waitMs)
    if (result === 'downloading' || result === 'error') return result
  }
  applyUpdate()
  return 'reloading'
}

export function registerPwa() {
  if (!import.meta.env.PROD || isNativeShell()) return

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    set({ installPrompt: event as InstallPromptEvent })
  })
  window.addEventListener('appinstalled', () => set({ installPrompt: null }))

  if (!('serviceWorker' in navigator)) return
  window.addEventListener('load', () => {
    // The base path ("/" or "/life-os-app/"): the worker and its scope live under it.
    const base = import.meta.env.BASE_URL
    navigator.serviceWorker
      .register(`${base}sw.js`, { scope: base })
      .then((registered) => {
        registration = registered
        offer(registered.waiting)
        registered.addEventListener('updatefound', () => {
          const installing = registered.installing
          installing?.addEventListener('statechange', () => {
            if (installing.state === 'installed') offer(installing)
          })
        })
        // Long-lived tabs check for a new version every hour.
        window.setInterval(() => void registered.update().catch(() => undefined), 60 * 60 * 1000)
      })
      .catch(() => undefined)
  })
}
