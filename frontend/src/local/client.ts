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
  addEventListener(type: 'error' | 'messageerror', listener: (event: Event) => void): void
  terminate?(): void
}

const FAILED_MESSAGE = "Life OS can't open its data on this device."

/** Erase still goes to a worker whose database failed to open, so the member can always start again. */
const isErase = (req: LocalRequest) => req.method === 'POST' && req.path.split('?')[0] === '/local/erase'

/** Pass a factory so `retry()` can start a fresh worker (a failed SQLite init is cached inside the old one). */
export function startLocalClient(worker?: WorkerLike | (() => WorkerLike)): LocalClient {
  const create: () => WorkerLike =
    typeof worker === 'function'
      ? worker
      : worker
        ? () => worker
        : () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  let w: WorkerLike
  let state: WorkerState = { kind: 'starting' }
  /** The worker itself died (error event): nothing will answer, not even erase. */
  let crashed = false
  let nextId = 1
  const listeners = new Set<() => void>()
  const pending = new Map<number, (r: LocalResponse) => void>()
  const queued: { id: number; req: LocalRequest }[] = []

  function failAll() {
    for (const [id, resolve] of [...pending]) {
      resolve(UNAVAILABLE)
      pending.delete(id)
    }
    queued.length = 0
  }

  function setState(next: WorkerState) {
    state = next
    if (next.kind === 'ready') {
      for (const item of queued.splice(0)) w.postMessage({ type: 'request', ...item })
    } else if (next.kind !== 'starting') {
      failAll()
    }
    listeners.forEach((l) => l())
  }

  function attach(target: WorkerLike) {
    w = target
    crashed = false
    target.addEventListener('message', (event) => {
      if (target !== w) return
      const message = event.data
      if (message.type === 'state') setState(message.state)
      else {
        pending.get(message.id)?.(message.response)
        pending.delete(message.id)
      }
    })
    const onCrash = () => {
      if (target !== w) return
      crashed = true
      setState({ kind: 'failed', message: FAILED_MESSAGE })
    }
    target.addEventListener('error', onCrash)
    target.addEventListener('messageerror', onCrash)
  }

  attach(create())

  return {
    state: () => state,
    subscribe(l) {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    request(req) {
      const eraseAfterFailure = state.kind === 'failed' && !crashed && isErase(req)
      if (state.kind === 'busy' || (state.kind === 'failed' && !eraseAfterFailure)) return Promise.resolve(UNAVAILABLE)
      return new Promise((resolve) => {
        const id = nextId++
        pending.set(id, resolve)
        if (state.kind === 'ready' || eraseAfterFailure) w.postMessage({ type: 'request', id, req })
        else queued.push({ id, req })
      })
    },
    retry() {
      failAll()
      w.terminate?.()
      attach(create())
      setState({ kind: 'starting' })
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
