import type { LocalRouter } from './router'
import type { Database } from './db/database'
import type { LockService } from './lock/lock-service'
import { registerFoundationRoutes } from './handlers/foundation'

export interface RouteDeps {
  db: Database
  /** The one lock service of this worker; its key ring is handed to every request. */
  lock: LockService
}

/** Hook point: each feature registers its handlers here. Register literal paths before `:param` paths. */
export function registerRoutes(router: LocalRouter, deps: RouteDeps): void {
  registerFoundationRoutes(router, deps)
}
