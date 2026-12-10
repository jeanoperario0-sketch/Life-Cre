import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { DatabaseBusyError, OPFS_POOL_OPTIONS, openMemoryDatabase } from './db/database'
import { memorySnapshots } from './db/migrations'
import { startLocalClient, type LocalClient } from './client'
import { fakeWorker, type FakeWorker } from './fake-worker'
import { localTransport } from './transport'
import { LocalRouter } from './router'
import * as routes from './routes'
import { ApiError, apiRequest, envelope, fetchTransport, setApiTransport } from '@/services/api-client'

const memoryHost = () => ({ open: openMemoryDatabase, snapshots: memorySnapshots })
const until = async (client: LocalClient, kind: string) => {
  for (let i = 0; i < 200 && client.state().kind !== kind; i++) await new Promise((r) => setTimeout(r, 5))
  expect(client.state().kind).toBe(kind)
}

describe('apiRequest transport', () => {
  it('uses the configured transport and never calls fetch', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    setApiTransport(async () => ({ status: 200, json: { data: { n: 3 } } }))
    try {
      const res = await apiRequest('/thing', { schema: envelope(z.object({ n: z.number() })) })
      expect(res.data.n).toBe(3)
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally {
      setApiTransport(fetchTransport)
      fetchSpy.mockRestore()
    }
  })

  it('maps transport errors through toApiError', async () => {
    setApiTransport(async () => ({
      status: 422,
      json: { error: { code: 'validation_failed', message: 'Some fields need attention.', fields: { name: ['Required'] } } },
    }))
    try {
      const error = await apiRequest('/thing', { method: 'POST', body: {} }).catch((e: unknown) => e)
      expect(error).toBeInstanceOf(ApiError)
      expect(error).toMatchObject({ status: 422, code: 'validation_failed', fields: { name: ['Required'] } })
    } finally {
      setApiTransport(fetchTransport)
    }
  })
})

describe('localTransport with a worker', () => {
  async function ready(register?: (router: LocalRouter) => void) {
    if (register) vi.spyOn(routes, 'registerRoutes').mockImplementation((router) => register(router))
    const client = startLocalClient(fakeWorker(memoryHost()))
    await until(client, 'ready')
    return client
  }

  it('reaches the worker router and keeps binary bodies and results intact', async () => {
    const client = await ready((router) => {
      router.register('POST', '/echo', (ctx) => ({ status: 200, json: { data: { bytes: (ctx.body as { bytes: Uint8Array }).bytes } } }))
    })
    setApiTransport(localTransport(client))
    try {
      const res = await apiRequest<{ data: { bytes: Uint8Array } }>('/echo', { method: 'POST', body: { bytes: new Uint8Array([1, 2, 3]) } })
      expect(ArrayBuffer.isView(res.data.bytes)).toBe(true)
      expect(Array.from(res.data.bytes)).toEqual([1, 2, 3])
    } finally {
      setApiTransport(fetchTransport)
      vi.restoreAllMocks()
    }
  })

  it('converts FormData to fields and file bytes', async () => {
    const client = await ready((router) => {
      router.register('POST', '/upload', (ctx) => ({ status: 200, json: { data: ctx.body } }))
    })
    const form = new FormData()
    form.append('title', 'hi')
    form.append('file', new File([new Uint8Array([9, 8, 7])], 'a.png', { type: 'image/png' }))
    const res = await localTransport(client)({ method: 'POST', path: '/upload', body: form })
    const body = (res.json as { data: { fields: object; files: { name: string; type: string; bytes: Uint8Array }[] } }).data
    expect(body.fields).toEqual({ title: 'hi' })
    expect(body.files[0]).toMatchObject({ name: 'a.png', type: 'image/png' })
    expect(Array.from(body.files[0]!.bytes)).toEqual([9, 8, 7])
    vi.restoreAllMocks()
  })

  it('strips /api/v1 from raw paths', async () => {
    const client = await ready((router) => {
      router.register('GET', '/ping', () => ({ status: 200, json: { data: 'pong' } }))
    })
    const res = await localTransport(client)({ method: 'GET', path: '/api/v1/ping', rawPath: true })
    expect(res.json).toEqual({ data: 'pong' })
    vi.restoreAllMocks()
  })

  it('rejects with AbortError when aborted before the answer', async () => {
    const client = await ready((router) => {
      router.register('GET', '/slow', () => new Promise(() => {}))
    })
    const controller = new AbortController()
    const pending = localTransport(client)({ method: 'GET', path: '/slow', signal: controller.signal })
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    vi.restoreAllMocks()
  })

  it('answers unknown routes with 501 and queues requests sent before ready', async () => {
    const client = startLocalClient(fakeWorker(memoryHost()))
    expect(client.state().kind).toBe('starting')
    const res = await localTransport(client)({ method: 'GET', path: '/nothing' })
    expect(res.status).toBe(501)
    await until(client, 'ready')
    const state = client.state()
    expect(state).toMatchObject({ kind: 'ready', setup: false })
  })

  it('reports busy, rejects with 503, and recovers on retry', async () => {
    let busy = true
    const workers: FakeWorker[] = []
    const client = startLocalClient(() => {
      const w = fakeWorker({
        snapshots: memorySnapshots,
        open: async () => {
          if (busy) throw new DatabaseBusyError()
          return openMemoryDatabase()
        },
      })
      workers.push(w)
      return w
    })
    await until(client, 'busy')
    const res = await localTransport(client)({ method: 'GET', path: '/x' })
    expect(res).toMatchObject({ status: 503, json: { error: { code: 'database_unavailable', message: "Life OS can't open its data right now." } } })
    busy = false
    client.retry()
    expect(workers).toHaveLength(2)
    expect(workers[0]!.terminated).toBe(true)
    await until(client, 'ready')
  })

  it('fails queued requests with 503 when the worker errors before ready', async () => {
    const worker = fakeWorker({ snapshots: memorySnapshots, open: () => new Promise(() => {}) })
    const client = startLocalClient(worker)
    const answer = localTransport(client)({ method: 'GET', path: '/x' })
    worker.fail()
    expect(client.state().kind).toBe('failed')
    expect(await answer).toMatchObject({ status: 503, json: { error: { code: 'database_unavailable' } } })
  })

  it('fails pending requests with 503 when the worker errors after ready', async () => {
    vi.spyOn(routes, 'registerRoutes').mockImplementation((router) => router.register('GET', '/slow', () => new Promise(() => {})))
    const worker = fakeWorker(memoryHost())
    const client = startLocalClient(worker)
    await until(client, 'ready')
    const answer = localTransport(client)({ method: 'GET', path: '/slow' })
    await new Promise((r) => setTimeout(r, 5))
    worker.fail()
    expect(client.state()).toMatchObject({ kind: 'failed' })
    expect(await answer).toMatchObject({ status: 503 })
    vi.restoreAllMocks()
  })

  it('closes the database when migration fails', async () => {
    const db = await openMemoryDatabase()
    const close = vi.spyOn(db, 'close')
    const client = startLocalClient(
      fakeWorker({ open: async () => db, snapshots: () => ({ ...memorySnapshots(), load: async () => { throw new Error('boom') } }) }),
    )
    await until(client, 'failed')
    expect(close).toHaveBeenCalled()
  })

  it('keeps the member data when OPFS init fails', () => {
    expect(OPFS_POOL_OPTIONS).toMatchObject({ name: 'lifeos', preserveOnInitFailure: true })
  })

  it('reports failed with a plain message that has no record content', async () => {
    const client = startLocalClient(
      fakeWorker({ snapshots: memorySnapshots, open: async () => { throw new Error('INSERT INTO journal VALUES (secret text)') } }),
    )
    await until(client, 'failed')
    const state = client.state()
    expect(state.kind === 'failed' && state.message).not.toContain('secret')
    const res = await localTransport(client)({ method: 'GET', path: '/x' })
    expect(res.status).toBe(503)
  })
})

describe('data from a newer version of Life OS', () => {
  it('does not open it, says to reload, keeps the data and refuses erase', async () => {
    const db = await openMemoryDatabase()
    db.exec("CREATE TABLE future (v TEXT); INSERT INTO future (v) VALUES ('kept'); PRAGMA user_version = 9999;")
    const before = db.exportBytes()
    const wipe = vi.fn(async () => {})
    const client = startLocalClient(fakeWorker({ open: async () => db, snapshots: memorySnapshots, wipe }))
    await until(client, 'failed')
    expect(client.state()).toEqual({ kind: 'failed', message: 'This copy of Life OS is older than your data. Reload to update.', reload: true })
    const send = localTransport(client)
    expect((await send({ method: 'GET', path: '/local/lock' })).status).toBe(503)
    expect((await send({ method: 'POST', path: '/local/erase', body: { confirm: 'ERASE' } })).status).toBe(503)
    expect(wipe).not.toHaveBeenCalled()
    const reopened = await openMemoryDatabase()
    reopened.importBytes(before)
    expect(reopened.all('SELECT v FROM future')).toEqual([{ v: 'kept' }])
  })
})

describe('host wiring', () => {
  it('builds one lock service: locked routes answer 423 until the PIN unlocks them', async () => {
    const client = startLocalClient(fakeWorker(memoryHost()))
    await until(client, 'ready')
    const send = localTransport(client)
    expect((await send({ method: 'GET', path: '/local/lock' })).json).toEqual({ data: { state: 'no_pin', auto_lock_minutes: 5 } })
    expect((await send({ method: 'GET', path: '/me' })).status).toBe(423)
    expect((await send({ method: 'POST', path: '/local/lock/setup', body: { pin: '123456', display_name: 'Sam', currency: 'PHP' } })).status).toBe(204)
    expect((await send({ method: 'POST', path: '/local/lock/unlock', body: { pin: '123456' } })).json).toMatchObject({ data: { state: 'unlocked' } })
    expect((await send({ method: 'GET', path: '/me' })).status).toBe(200)
  }, 20_000)
})
