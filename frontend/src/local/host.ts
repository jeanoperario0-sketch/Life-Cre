import { DatabaseBusyError, type Database } from './db/database'
import { eraseRefusal } from './backup/backup-service'
import { LockService } from './lock/lock-service'
import { migrate, type Snapshots } from './db/migrations'
import { LocalRouter } from './router'
import { registerRoutes } from './routes'
import { noContent, toErrorResponse, type LocalResponse } from './errors'
import { UNAVAILABLE, type FromWorker, type LocalRequestMessage, type ToWorker } from './protocol'

export interface HostDeps {
  open: () => Promise<Database>
  snapshots: () => Snapshots
  /**
   * The durable copy a backup import keeps of the data it replaces (pre-import.sqlite3). One left at start means
   * an import did not finish: it is put back before anything else.
   */
  importCopy: () => Snapshots
  /**
   * Deletes the database file and every other Life OS file on this device. Called with the database closed. The
   * worker is restarted afterwards, so it may leave this worker unable to reopen storage.
   */
  wipe: () => Promise<void>
  post: (message: FromWorker) => void
}

/** The worker's logic, apart from the `self` wiring so tests can run it in-process. Returns the message handler. */
export function createHost({ open, snapshots, importCopy, wipe, post }: HostDeps): (message: ToWorker) => void {
  let router = new LocalRouter()
  let db: Database | null = null
  let lock: LockService | null = null
  let starting = false
  /** The database failed to open (not busy): erase is still allowed, so the member is never stuck. */
  let failed = false

  async function start() {
    if (starting) return
    starting = true
    failed = false
    post({ type: 'state', state: { kind: 'starting' } })
    try {
      db = await open()
      const snaps = snapshots()
      const copy = importCopy()
      // An import stopped part-way: put the member's data back. The import's own pre-migration copy holds backup
      // data, so it goes before the pre-import copy; the pre-import copy goes last, once nothing can win over it.
      const leftover = await copy.load()
      if (leftover) {
        db.importBytes(leftover)
        await snaps.clear()
        await copy.clear()
      }
      const migration = await migrate(db, snaps)
      router = new LocalRouter()
      lock = new LockService(db, () => new Date())
      registerRoutes(router, { db, lock, snapshots: snaps, importCopy: copy, erase: () => erase(snaps, copy) })
      const setup = db.get('SELECT 1 AS x FROM profile WHERE id = ?', ['me']) !== undefined
      post({ type: 'state', state: { kind: 'ready', migration, setup, importRestored: leftover !== null } })
    } catch (error) {
      try {
        db?.close()
      } catch {
        // already closed or never opened
      }
      db = null
      lock = null
      failed = !(error instanceof DatabaseBusyError)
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
   * pre-migration and pre-import copies and then every other Life OS file are deleted. The copies go first, so a
   * failure part-way can never leave one that a later start would restore. The app starts a fresh worker after.
   */
  async function erase(snaps: Snapshots, copy: Snapshots) {
    const current = db
    lock?.lock()
    db = null
    lock = null
    failed = false
    try {
      current?.close()
    } catch {
      // already closed
    }
    await snaps.clear()
    await copy.clear()
    await wipe()
  }

  /** Erase for a database that failed to open: no router, so the confirmation is checked here. */
  async function eraseWithoutDatabase(body: unknown): Promise<LocalResponse> {
    try {
      const refusal = eraseRefusal(body)
      if (refusal) throw refusal
      await erase(snapshots(), importCopy())
      return noContent()
    } catch (error) {
      return toErrorResponse(error)
    }
  }

  const isErase = (req: LocalRequestMessage['req']) => req.method === 'POST' && req.path.split('?')[0]?.replace(/\/+$/, '') === '/local/erase'

  void start()

  return (message) => {
    if (message.type === 'retry') {
      if (!db) void start()
      return
    }
    const { id, req } = message
    if (!db) {
      if (failed && !starting && isErase(req)) {
        void eraseWithoutDatabase(req.body).then((response) => post({ type: 'response', id, response }))
        return
      }
      post({ type: 'response', id, response: UNAVAILABLE })
      return
    }
    void router.dispatch(req, { db, now: new Date(), keys: lock?.keys() ?? null }).then((response) => post({ type: 'response', id, response }))
  }
}
