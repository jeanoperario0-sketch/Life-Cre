/// <reference lib="webworker" />
import { openOpfsDatabase } from './db/database'
import { opfsSnapshots } from './db/migrations'
import { createHost } from './host'
import type { FromWorker, ToWorker } from './protocol'

const handle = createHost({
  open: openOpfsDatabase,
  snapshots: opfsSnapshots,
  post: (message: FromWorker) => self.postMessage(message),
})
self.addEventListener('message', (event: MessageEvent<ToWorker>) => handle(event.data))
