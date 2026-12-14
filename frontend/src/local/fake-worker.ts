import { createHost, type HostDeps } from './host'
import { memorySnapshots } from './db/migrations'
import type { WorkerLike } from './client'
import type { FromWorker, ToWorker } from './protocol'

/** Test helper: runs the real host in-process. Messages are structured-cloned both ways, like a real Worker. */
export type FakeWorker = WorkerLike & { sent: ToWorker[]; terminated: boolean; fail(): void }

/** `wipe` defaults to doing nothing and `importCopy` to an in-memory copy; tests of erase and import pass their own. */
export function fakeWorker(deps: Omit<HostDeps, 'post' | 'wipe' | 'importCopy'> & Partial<Pick<HostDeps, 'wipe' | 'importCopy'>>): FakeWorker {
  const listeners: ((e: MessageEvent<FromWorker>) => void)[] = []
  const errorListeners: ((e: Event) => void)[] = []
  const sent: ToWorker[] = []
  let handle: ((m: ToWorker) => void) | undefined
  const deliver = (m: FromWorker) => {
    const data = structuredClone(m)
    // Deliver asynchronously, as a real worker would.
    queueMicrotask(() => listeners.forEach((l) => l({ data } as MessageEvent<FromWorker>)))
  }
  const worker: FakeWorker = {
    sent,
    terminated: false,
    fail() {
      errorListeners.forEach((l) => l(new Event('error')))
    },
    terminate() {
      worker.terminated = true
      handle = undefined
    },
    postMessage(message) {
      sent.push(message)
      const copy = structuredClone(message)
      queueMicrotask(() => handle?.(copy))
    },
    addEventListener(type: string, listener: (e: never) => void) {
      if (type === 'message') listeners.push(listener as (e: MessageEvent<FromWorker>) => void)
      else errorListeners.push(listener as (e: Event) => void)
    },
  }
  handle = createHost({ wipe: async () => {}, importCopy: memorySnapshots, ...deps, post: deliver })
  return worker
}
