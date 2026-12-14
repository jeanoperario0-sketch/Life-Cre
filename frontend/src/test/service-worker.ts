import { vi } from 'vitest'

/** Test stand-ins for the service worker APIs jsdom lacks (src/pwa/pwa.ts update flow). */

type Listener = () => void

/** A service worker whose state the test moves along. */
export function fakeServiceWorker(state: ServiceWorkerState) {
  const listeners: Listener[] = []
  return {
    state,
    postMessage: vi.fn(),
    addEventListener: (_type: string, fn: Listener) => void listeners.push(fn),
    removeEventListener: (_type: string, fn: Listener) => void listeners.splice(listeners.indexOf(fn), 1),
    moveTo(next: ServiceWorkerState) {
      this.state = next
      listeners.slice().forEach((l) => l())
    },
  }
}
export type FakeServiceWorker = ReturnType<typeof fakeServiceWorker>

/** A registration whose update() finds `found` (or nothing); `waiting` is a worker already downloaded. */
export function fakeRegistration(found: FakeServiceWorker | null, { waiting = null, onUpdate }: { waiting?: FakeServiceWorker | null; onUpdate?: (worker: FakeServiceWorker) => void } = {}) {
  const registration = {
    installing: null as FakeServiceWorker | null,
    waiting,
    update: vi.fn(async () => {
      if (!found) return
      registration.installing = found
      onUpdate?.(found)
    }),
  }
  return registration
}

/**
 * Puts a `navigator.serviceWorker` in place: controlled by a worker unless `controller: null`; `getRegistration`
 * answers `registration`. Returns a restore function.
 */
export function stubServiceWorkerContainer({ controller = {}, registration }: { controller?: object | null; registration?: unknown } = {}) {
  const original = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker')
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { controller, addEventListener: () => undefined, getRegistration: async () => registration },
  })
  return () => {
    if (original) Object.defineProperty(navigator, 'serviceWorker', original)
    else delete (navigator as { serviceWorker?: unknown }).serviceWorker
  }
}
