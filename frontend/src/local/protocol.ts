import type { MigrationOutcome } from './db/migrations'
import type { LocalRequest, LocalResponse } from './router'

export type WorkerState =
  | { kind: 'starting' }
  | { kind: 'busy' }
  /** `importRestored`: a backup import did not finish, so the data from before it was put back at start. */
  | { kind: 'ready'; migration: MigrationOutcome; setup: boolean; importRestored?: boolean }
  /** `reload`: the data is from a newer Life OS; only a reload (to that version) helps, so Retry and Erase are not offered. */
  | { kind: 'failed'; message: string; reload?: boolean }

export type LocalRequestMessage = { type: 'request'; id: number; req: LocalRequest }
export type ToWorker = LocalRequestMessage | { type: 'retry' }

export type FromWorker =
  | { type: 'state'; state: WorkerState }
  | { type: 'response'; id: number; response: LocalResponse }

export const UNAVAILABLE: LocalResponse = {
  status: 503,
  json: { error: { code: 'database_unavailable', message: "Life OS can't open its data right now." } },
}
