import { createHost, type HostDeps } from './host'
import type { WorkerLike } from './client'
import type { FromWorker, ToWorker } from './protocol'

/** Test helper: runs the real host in-process. Messages are structured-cloned both ways, like a real Worker. */
export function fakeWorker(deps: Omit<HostDeps, 'post'>): WorkerLike & { sent: ToWorker[] } {
  const listeners: ((e: MessageEvent<FromWorker>) => void)[] = []
  const sent: ToWorker[] = []
  let handle: ((m: ToWorker) => void) | undefined
  const deliver = (m: FromWorker) => {
    const data = structuredClone(m)
    // Deliver asynchronously, as a real worker would.
    queueMicrotask(() => listeners.forEach((l) => l({ data } as MessageEvent<FromWorker>)))
  }
  const worker: WorkerLike & { sent: ToWorker[] } = {
    sent,
    postMessage(message) {
      sent.push(message)
      const copy = structuredClone(message)
      queueMicrotask(() => handle?.(copy))
    },
    addEventListener(_type, listener) {
      listeners.push(listener)
    },
  }
  handle = createHost({ ...deps, post: deliver })
  return worker
}
