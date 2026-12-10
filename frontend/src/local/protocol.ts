import type { MigrationOutcome } from './db/migrations'
import type { LocalRequest, LocalResponse } from './router'

export type WorkerState =
  | { kind: 'starting' }
  | { kind: 'busy' }
  | { kind: 'ready'; migration: MigrationOutcome; setup: boolean }
  | { kind: 'failed'; message: string }

export type ToWorker = { type: 'request'; id: number; req: LocalRequest } | { type: 'retry' }

export type FromWorker =
  | { type: 'state'; state: WorkerState }
  | { type: 'response'; id: number; response: LocalResponse }

export const UNAVAILABLE: LocalResponse = {
  status: 503,
  json: { error: { code: 'database_unavailable', message: "Life OS can't open its data right now." } },
}
