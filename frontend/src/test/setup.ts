import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { setLocalClient } from '@/local/client'
import { fetchTransport, setApiTransport } from '@/services/api-client'
import { server } from './server'
import { stubLocalClient } from './local'

// Lazy routes plus MSW can take over 1 s for the first render when all files run in parallel; findBy* waits up to 3 s.
configure({ asyncUtilTimeout: 3000 })

// jsdom gaps used by Radix and next-themes.
if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList
}
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver
Element.prototype.scrollIntoView ??= () => {}
Element.prototype.hasPointerCapture ??= () => false
Element.prototype.releasePointerCapture ??= () => {}

// Page tests run with the worker reported ready; requests go over MSW unless a test stubs the transport.
setLocalClient(stubLocalClient())

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
afterEach(() => {
  cleanup()
  setApiTransport(fetchTransport)
  setLocalClient(stubLocalClient())
  server.resetHandlers()
  document.cookie = 'XSRF-TOKEN=; Max-Age=0; path=/'
})
afterAll(() => server.close())
