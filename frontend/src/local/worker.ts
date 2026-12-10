/// <reference lib="webworker" />
import { openOpfsDatabase, wipeOpfsDatabase } from './db/database'
import { opfsSnapshots } from './db/migrations'
import { createHost } from './host'
import type { FromWorker, ToWorker } from './protocol'

const handle = createHost({
  open: openOpfsDatabase,
  snapshots: opfsSnapshots,
  wipe: wipeOpfsDatabase,
  post: (message: FromWorker) => self.postMessage(message),
})
self.addEventListener('message', (event: MessageEvent<ToWorker>) => handle(event.data))
