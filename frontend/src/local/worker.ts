/// <reference lib="webworker" />
import { openOpfsDatabase, wipeOpfs } from './db/database'
import { opfsImportCopy, opfsSnapshots } from './db/migrations'
import { createHost } from './host'
import type { FromWorker, ToWorker } from './protocol'

const handle = createHost({
  open: openOpfsDatabase,
  snapshots: opfsSnapshots,
  importCopy: opfsImportCopy,
  wipe: wipeOpfs,
  post: (message: FromWorker) => self.postMessage(message),
})
self.addEventListener('message', (event: MessageEvent<ToWorker>) => handle(event.data))
