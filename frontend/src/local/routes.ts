import type { LocalRouter } from './router'
import type { Database } from './db/database'

export interface RouteDeps {
  db: Database
}

/** Hook point: later tasks register their handlers here. */
export function registerRoutes(router: LocalRouter, deps: RouteDeps): void {
  void router
  void deps
}
