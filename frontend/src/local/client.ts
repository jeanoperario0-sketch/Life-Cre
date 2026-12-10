import { useSyncExternalStore } from 'react'
import { UNAVAILABLE, type FromWorker, type ToWorker, type WorkerState } from './protocol'
import type { LocalRequest, LocalResponse } from './router'

export type { WorkerState } from './protocol'

export interface LocalClient {
  state(): WorkerState
  subscribe(l: () => void): () => void
  request(req: LocalRequest): Promise<LocalResponse>
  retry(): void
}

/** The part of `Worker` the client uses; tests pass an in-process fake. */
export interface WorkerLike {
  postMessage(message: ToWorker): void
  addEventListener(type: 'message', listener: (event: MessageEvent<FromWorker>) => void): void
}

export function startLocalClient(worker?: WorkerLike): LocalClient {
  const w: WorkerLike = worker ?? new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  let state: WorkerState = { kind: 'starting' }
  let nextId = 1
  const listeners = new Set<() => void>()
  const pending = new Map<number, (r: LocalResponse) => void>()
  const queued: { id: number; req: LocalRequest }[] = []

  function setState(next: WorkerState) {
    state = next
    if (next.kind === 'ready') {
      for (const item of queued.splice(0)) w.postMessage({ type: 'request', ...item })
    } else if (next.kind !== 'starting') {
      for (const item of queued.splice(0)) {
        pending.get(item.id)?.(UNAVAILABLE)
        pending.delete(item.id)
      }
    }
    listeners.forEach((l) => l())
  }

  w.addEventListener('message', (event) => {
    const message = event.data
    if (message.type === 'state') setState(message.state)
    else {
      pending.get(message.id)?.(message.response)
      pending.delete(message.id)
    }
  })

  return {
    state: () => state,
    subscribe(l) {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    request(req) {
      if (state.kind === 'busy' || state.kind === 'failed') return Promise.resolve(UNAVAILABLE)
      return new Promise((resolve) => {
        const id = nextId++
        pending.set(id, resolve)
        if (state.kind === 'ready') w.postMessage({ type: 'request', id, req })
        else queued.push({ id, req })
      })
    },
    retry() {
      w.postMessage({ type: 'retry' })
    },
  }
}

let current: LocalClient | null = null

export function setLocalClient(client: LocalClient | null): void {
  current = client
}

export function getLocalClient(): LocalClient | null {
  return current
}

const STARTING: WorkerState = { kind: 'starting' }
const noSubscribe = () => () => {}

export function useWorkerState(): WorkerState {
  const client = getLocalClient()
  return useSyncExternalStore(client ? client.subscribe : noSubscribe, client ? client.state : () => STARTING)
}
