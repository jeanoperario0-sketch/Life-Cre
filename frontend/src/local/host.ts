import { DatabaseBusyError, type Database } from './db/database'
import { eraseRefusal } from './backup/backup-service'
import { LockService, type LockServiceOptions } from './lock/lock-service'
import { loadValidCopy, migrate, type Migration, type Snapshots } from './db/migrations'
import { LocalRouter, routePath } from './router'
import { registerRoutes } from './routes'
import { LocalError, noContent, toErrorResponse, type LocalResponse } from './errors'
import { UNAVAILABLE, type FromWorker, type LocalRequestMessage, type ToWorker } from './protocol'

export const NEWER_DATA_MESSAGE = 'This copy of Life OS is older than your data. Reload to update.'

/** The data on this device was written by a newer Life OS; this copy must not read or change it. */
class NewerDataError extends Error {}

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
  /** Tests only: a small PBKDF2 count for the lock service. */
  lockOptions?: LockServiceOptions
  /** Tests only: the migrations this copy of Life OS knows (default: the shipped ones). */
  migrations?: Migration[]
}

/** The worker's logic, apart from the `self` wiring so tests can run it in-process. Returns the message handler. */
export function createHost({ open, snapshots, importCopy, wipe, post, lockOptions, migrations }: HostDeps): (message: ToWorker) => void {
  let router = new LocalRouter()
  let db: Database | null = null
  let lock: LockService | null = null
  let starting = false
  /** The database failed to open (not busy): erase is still allowed, so the member is never stuck. */
  let failed = false
  /** Backup imports accepted and not finished. While one runs, every other request but GET /local/lock is refused (409). */
  let importsRunning = 0
  /** Requests dispatched and not answered yet. An import starts only once these have finished. */
  const inFlight = new Set<Promise<unknown>>()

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
      const leftover = await loadValidCopy(copy)
      if (leftover) {
        db.importBytes(leftover)
        await snaps.clear()
        await copy.clear()
      }
      const migration = await migrate(db, snaps, migrations)
      if (migration.status === 'newer') throw new NewerDataError()
      router = new LocalRouter()
      lock = new LockService(db, () => new Date(), lockOptions)
      registerRoutes(router, { db, lock, snapshots: snaps, importCopy: copy, erase: () => erase(snaps, copy), migrations })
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
      // Erase stays possible for data that will not open, never for data that is only newer than this copy.
      failed = !(error instanceof DatabaseBusyError) && !(error instanceof NewerDataError)
      // Plain message only: errors can carry SQL text, which may contain record content.
      post({
        type: 'state',
        state:
          error instanceof DatabaseBusyError
            ? { kind: 'busy' }
            : error instanceof NewerDataError
              ? { kind: 'failed', message: NEWER_DATA_MESSAGE, reload: true }
              : { kind: 'failed', message: "Life OS can't open its data on this device." },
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

  const is = (req: LocalRequestMessage['req'], method: string, path: string) => req.method === method && routePath(req.path) === path
  const isErase = (req: LocalRequestMessage['req']) => is(req, 'POST', '/local/erase')
  const restoreRunning = new LocalError(409, 'restore_running', 'A restore is running. Wait for it to finish.')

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
    // An import replaces the database and the lock over several awaits. It runs alone: anything else in between could
    // read half-restored data, write into it (lost, or written under the old key), erase or unlock a half-restored
    // device, or start a second import that would save the backup's data as the copy of the member's. Only the lock
    // status, which the lock screen polls, still answers.
    if (importsRunning > 0 && !is(req, 'GET', '/local/lock')) {
      post({ type: 'response', id, response: restoreRunning.toResponse() })
      return
    }
    const importing = is(req, 'POST', '/local/backup/import')
    // The import also waits for every request already running to finish, so none of them can change the data after
    // its copy is taken, or the lock row after it is replaced.
    if (importing) importsRunning++
    // An erase that was already running may have closed the database by the time the import's turn comes.
    const dispatch = () =>
      db ? router.dispatch(req, { db, now: new Date(), keys: lock?.keys() ?? null }) : Promise.resolve(UNAVAILABLE)
    const answered = (importing ? Promise.allSettled([...inFlight]).then(dispatch) : dispatch())
      .finally(() => {
        if (importing) importsRunning--
      })
      .then((response) => post({ type: 'response', id, response }))
    inFlight.add(answered)
    void answered.finally(() => inFlight.delete(answered))
  }
}
