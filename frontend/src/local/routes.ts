import type { LocalRouter } from './router'
import type { Database } from './db/database'
import type { Migration, Snapshots } from './db/migrations'
import type { LockService } from './lock/lock-service'
import { registerFoundationRoutes } from './handlers/foundation'
import { registerBackupRoutes } from './backup/backup-service'

export interface RouteDeps {
  db: Database
  /** The one lock service of this worker; its key ring is handed to every request. */
  lock: LockService
  /** Where `migrate` keeps its pre-migration copy; a restored backup is migrated with it. */
  snapshots: Snapshots
  /** Durable copy of the current data while a backup import replaces it (pre-import.sqlite3). */
  importCopy: Snapshots
  /** Closes the database and deletes every Life OS file on this device (the host owns the files). */
  erase: () => Promise<void>
  /** Tests only: the migrations a restored backup is brought up to. Defaults to MIGRATIONS. */
  migrations?: Migration[]
}

/** Hook point: each feature registers its handlers here. Register literal paths before `:param` paths. */
export function registerRoutes(router: LocalRouter, deps: RouteDeps): void {
  registerFoundationRoutes(router, deps)
  registerBackupRoutes(router, deps)
}
