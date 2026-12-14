/**
 * Test helper for `vi.mock('@sqlite.org/sqlite-wasm', () => import('@/test/sqlite-wasm-browser'))`: the browser
 * build of sqlite-wasm (the one the app ships, with the opfs-sahpool VFS) instead of the Node build Vitest picks by
 * default, with its wasm read from disk. Pair it with `installFakeOpfs()` to run the real pool in jsdom.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import browserInit from '../../node_modules/@sqlite.org/sqlite-wasm/dist/index.mjs'
import type sqlite3InitModule from '@sqlite.org/sqlite-wasm'

const wasm = readFileSync(path.resolve(process.cwd(), 'node_modules/@sqlite.org/sqlite-wasm/dist/sqlite3.wasm'))

const init: typeof sqlite3InitModule = () =>
  (browserInit as (arg: object) => ReturnType<typeof sqlite3InitModule>)({
    instantiateWasm(imports: WebAssembly.Imports, done: (instance: WebAssembly.Instance) => void) {
      void WebAssembly.instantiate(wasm, imports).then((result) => done(result.instance))
      return {}
    },
  })

export default init
