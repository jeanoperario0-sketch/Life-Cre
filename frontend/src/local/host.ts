import { DatabaseBusyError, type Database } from './db/database'
import { LockService } from './lock/lock-service'
import { migrate, type Snapshots } from './db/migrations'
import { LocalRouter } from './router'
import { registerRoutes } from './routes'
import { UNAVAILABLE, type FromWorker, type ToWorker } from './protocol'

export interface HostDeps {
  open: () => Promise<Database>
  snapshots: () => Snapshots
  /**
   * Deletes the database file and every other Life OS file on this device. Called with the database closed. The
   * worker is restarted afterwards, so it may leave this worker unable to reopen storage.
   */
  wipe: () => Promise<void>
  post: (message: FromWorker) => void
}

/** The worker's logic, apart from the `self` wiring so tests can run it in-process. Returns the message handler. */
export function createHost({ open, snapshots, wipe, post }: HostDeps): (message: ToWorker) => void {
  let router = new LocalRouter()
  let db: Database | null = null
  let lock: LockService | null = null
  let starting = false

  async function start() {
    if (starting) return
    starting = true
    post({ type: 'state', state: { kind: 'starting' } })
    try {
      db = await open()
      const snaps = snapshots()
      const migration = await migrate(db, snaps)
      router = new LocalRouter()
      lock = new LockService(db, () => new Date())
      registerRoutes(router, { db, lock, snapshots: snaps, erase: () => erase(snaps) })
      const setup = db.get('SELECT 1 AS x FROM profile WHERE id = ?', ['me']) !== undefined
      post({ type: 'state', state: { kind: 'ready', migration, setup } })
    } catch (error) {
      try {
        db?.close()
      } catch {
        // already closed or never opened
      }
      db = null
      lock = null
      // Plain message only: errors can carry SQL text, which may contain record content.
      post({
        type: 'state',
        state: error instanceof DatabaseBusyError ? { kind: 'busy' } : { kind: 'failed', message: "Life OS can't open its data on this device." },
      })
    } finally {
      starting = false
    }
  }

  /**
   * Erase: from here on every request answers 503, the key ring is dropped and the database closed, then the
   * pre-migration copy and the database files are deleted. The copy goes first, so a failure part-way can never
   * leave a copy that a later start would restore over an emptied database. The app starts a fresh worker after.
   */
  async function erase(snaps: Snapshots) {
    const current = db
    lock?.lock()
    db = null
    lock = null
    try {
      current?.close()
    } catch {
      // already closed
    }
    await snaps.clear()
    await wipe()
  }

  void start()

  return (message) => {
    if (message.type === 'retry') {
      if (!db) void start()
      return
    }
    const { id, req } = message
    if (!db) {
      post({ type: 'response', id, response: UNAVAILABLE })
      return
    }
    void router.dispatch(req, { db, now: new Date(), keys: lock?.keys() ?? null }).then((response) => post({ type: 'response', id, response }))
  }
}
