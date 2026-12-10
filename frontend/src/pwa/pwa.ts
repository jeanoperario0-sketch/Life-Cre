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
let registration: ServiceWorkerRegistration | null = null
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
  reset: () => {
    waiting = null
    registration = null
    set({ updateReady: false, installPrompt: null })
  },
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

/**
 * Settings → App "Check for updates". Fetches only `${BASE_URL}version.json`, never from a cache, and compares it
 * with this build; it also asks the service worker to look for a new version, which the update banner then offers.
 * Nothing about the member is sent.
 */
export async function checkForUpdate(): Promise<'available' | 'current' | 'offline'> {
  let published: { version?: unknown; build?: unknown }
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}version.json`, { cache: 'no-store' })
    if (!response.ok) return 'offline'
    published = (await response.json()) as typeof published
  } catch {
    return 'offline'
  }
  await registration?.update().catch(() => undefined)
  const differs = published.version !== APP_VERSION || (typeof published.build === 'string' && published.build !== APP_BUILD)
  return differs || state.updateReady ? 'available' : 'current'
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
        const offer = (worker: ServiceWorker | null) => {
          // Only an update: the first install has no controller and needs no reload.
          if (worker && navigator.serviceWorker.controller) {
            waiting = worker
            set({ updateReady: true })
          }
        }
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
