/**
 * Test helper: an in-memory Origin Private File System, enough for sqlite-wasm's opfs-sahpool VFS and for the
 * app's own copies (pre-migration, pre-import) to run unchanged in jsdom. `install()` puts it on `globalThis` and
 * `navigator.storage`; `restore()` takes it away again.
 *
 * `control.full`: while set, a sync access handle write or truncate that would make a file larger throws a
 * DOMException named QuotaExceededError, as a browser does when the device or the origin's quota is full. Writes
 * inside a file's current size still work, as they do in a browser.
 */

type Bytes = Uint8Array<ArrayBuffer>

const notFound = (name: string) => new DOMException(`${name} was not found.`, 'NotFoundError')
const quotaExceeded = () => new DOMException('The quota has been exceeded.', 'QuotaExceededError')
const asBytes = (view: ArrayBufferView): Uint8Array => new Uint8Array(view.buffer, view.byteOffset, view.byteLength)

export interface FakeOpfsControl {
  /** While true, growing a file through a sync access handle throws QuotaExceededError. */
  full: boolean
  /** While true, sync access handle reads throw (a disk I/O error that is not about space). */
  failReads: boolean
}

class FakeSyncAccessHandle {
  #file: FakeFileHandle
  #control: FakeOpfsControl
  constructor(file: FakeFileHandle, control: FakeOpfsControl) {
    this.#file = file
    this.#control = control
  }
  read(view: ArrayBufferView, options?: { at?: number }): number {
    if (this.#control.failReads) throw new DOMException('The file could not be read.', 'InvalidStateError')
    const out = asBytes(view)
    const at = options?.at ?? 0
    const available = Math.max(0, Math.min(out.byteLength, this.#file.data.byteLength - at))
    out.set(this.#file.data.subarray(at, at + available))
    return available
  }
  write(view: ArrayBufferView, options?: { at?: number }): number {
    const input = asBytes(view)
    const at = options?.at ?? 0
    const end = at + input.byteLength
    if (this.#control.full && end > this.#file.data.byteLength) throw quotaExceeded()
    if (end > this.#file.data.byteLength) {
      const grown = new Uint8Array(end)
      grown.set(this.#file.data)
      this.#file.data = grown
    }
    this.#file.data.set(input, at)
    return input.byteLength
  }
  getSize(): number {
    return this.#file.data.byteLength
  }
  truncate(size: number): void {
    if (this.#control.full && size > this.#file.data.byteLength) throw quotaExceeded()
    const next = new Uint8Array(size)
    next.set(this.#file.data.subarray(0, Math.min(size, this.#file.data.byteLength)))
    this.#file.data = next
  }
  flush(): void {}
  close(): void {
    this.#file.locked = false
  }
}

class FakeHandle {
  readonly name: string
  readonly kind: 'file' | 'directory'
  constructor(name: string, kind: 'file' | 'directory') {
    this.name = name
    this.kind = kind
  }
}

class FakeFileHandle extends FakeHandle {
  data: Bytes = new Uint8Array(0)
  locked = false
  readonly #control: FakeOpfsControl
  constructor(name: string, control: FakeOpfsControl) {
    super(name, 'file')
    this.#control = control
  }
  async createSyncAccessHandle(): Promise<FakeSyncAccessHandle> {
    if (this.locked) throw new DOMException('Access handles cannot be created.', 'NoModificationAllowedError')
    this.locked = true
    return new FakeSyncAccessHandle(this, this.#control)
  }
  async getFile(): Promise<Blob> {
    return new Blob([this.data.slice()])
  }
  async createWritable() {
    const chunks: Uint8Array[] = []
    return {
      write: async (data: BufferSource) => {
        chunks.push(data instanceof ArrayBuffer ? new Uint8Array(data) : asBytes(data as ArrayBufferView).slice())
      },
      close: async () => {
        const total = chunks.reduce((sum, c) => sum + c.byteLength, 0)
        const out = new Uint8Array(total)
        let at = 0
        for (const c of chunks) {
          out.set(c, at)
          at += c.byteLength
        }
        this.data = out
      },
    }
  }
}

class FakeDirectoryHandle extends FakeHandle {
  readonly entries = new Map<string, FakeFileHandle | FakeDirectoryHandle>()
  readonly #control: FakeOpfsControl
  constructor(name: string, control: FakeOpfsControl) {
    super(name, 'directory')
    this.#control = control
  }
  async getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FakeDirectoryHandle> {
    const found = this.entries.get(name)
    if (found instanceof FakeDirectoryHandle) return found
    if (found) throw new DOMException(`${name} is a file.`, 'TypeMismatchError')
    if (!options?.create) throw notFound(name)
    const dir = new FakeDirectoryHandle(name, this.#control)
    this.entries.set(name, dir)
    return dir
  }
  async getFileHandle(name: string, options?: { create?: boolean }): Promise<FakeFileHandle> {
    const found = this.entries.get(name)
    if (found instanceof FakeFileHandle) return found
    if (found) throw new DOMException(`${name} is a directory.`, 'TypeMismatchError')
    if (!options?.create) throw notFound(name)
    const file = new FakeFileHandle(name, this.#control)
    this.entries.set(name, file)
    return file
  }
  async removeEntry(name: string, options?: { recursive?: boolean }): Promise<void> {
    const found = this.entries.get(name)
    if (!found) throw notFound(name)
    if (found instanceof FakeDirectoryHandle && found.entries.size > 0 && !options?.recursive) {
      throw new DOMException(`${name} is not empty.`, 'InvalidModificationError')
    }
    this.entries.delete(name)
  }
  async *keys(): AsyncIterableIterator<string> {
    for (const name of [...this.entries.keys()]) yield name
  }
  async *values(): AsyncIterableIterator<FakeFileHandle | FakeDirectoryHandle> {
    for (const handle of [...this.entries.values()]) yield handle
  }
  async *[Symbol.asyncIterator](): AsyncIterableIterator<[string, FakeFileHandle | FakeDirectoryHandle]> {
    for (const entry of [...this.entries.entries()]) yield entry
  }
  /** Test view: every path below this directory, files and directories, sorted. */
  paths(prefix = ''): string[] {
    const out: string[] = []
    for (const [name, handle] of this.entries) {
      out.push(`${prefix}${name}${handle instanceof FakeDirectoryHandle ? '/' : ''}`)
      if (handle instanceof FakeDirectoryHandle) out.push(...handle.paths(`${prefix}${name}/`))
    }
    return out.sort()
  }
}

export type FakeOpfsRoot = FakeDirectoryHandle

export interface FakeOpfs {
  root: FakeOpfsRoot
  control: FakeOpfsControl
  restore(): void
}

/** Installs a fresh, empty fake OPFS on this realm. */
export function installFakeOpfs(): FakeOpfs {
  const control: FakeOpfsControl = { full: false, failReads: false }
  const root = new FakeDirectoryHandle('', control)
  const g = globalThis as Record<string, unknown>
  const saved = {
    FileSystemHandle: g.FileSystemHandle,
    FileSystemDirectoryHandle: g.FileSystemDirectoryHandle,
    FileSystemFileHandle: g.FileSystemFileHandle,
    FileSystemSyncAccessHandle: g.FileSystemSyncAccessHandle,
    storage: Object.getOwnPropertyDescriptor(navigator, 'storage'),
  }
  g.FileSystemHandle = FakeHandle
  g.FileSystemDirectoryHandle = FakeDirectoryHandle
  g.FileSystemFileHandle = FakeFileHandle
  g.FileSystemSyncAccessHandle = FakeSyncAccessHandle
  Object.defineProperty(navigator, 'storage', { configurable: true, value: { getDirectory: async () => root } })
  return {
    root,
    control,
    restore() {
      g.FileSystemHandle = saved.FileSystemHandle
      g.FileSystemDirectoryHandle = saved.FileSystemDirectoryHandle
      g.FileSystemFileHandle = saved.FileSystemFileHandle
      g.FileSystemSyncAccessHandle = saved.FileSystemSyncAccessHandle
      if (saved.storage) Object.defineProperty(navigator, 'storage', saved.storage)
      else delete (navigator as unknown as Record<string, unknown>).storage
    },
  }
}
