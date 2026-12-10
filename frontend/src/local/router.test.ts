import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { LocalRouter } from './router'
import { LocalError, ok, validate } from './errors'
import type { Database } from './db/database'

const base = { db: {} as Database, now: new Date('2026-12-10T00:00:00Z'), keys: null }

describe('LocalRouter', () => {
  it('parses route params and query', async () => {
    const router = new LocalRouter()
    router.register('GET', '/habits/:id', (ctx) => ok({ id: ctx.params.id, archived: ctx.query.get('archived') }))
    const res = await router.dispatch({ method: 'GET', path: '/habits/a%20b/?archived=1' }, base)
    expect(res).toEqual({ status: 200, json: { data: { id: 'a b', archived: '1' } } })
  })

  it('returns 501 for an unknown route', async () => {
    const res = await new LocalRouter().dispatch({ method: 'GET', path: '/nope' }, base)
    expect(res.status).toBe(501)
    expect(res.json).toEqual({ error: { code: 'not_available_offline', message: "This part of Life OS isn't available offline yet." } })
  })

  it('runs the guard with the matched route key before the handler, not for unknown routes', async () => {
    const router = new LocalRouter()
    const seen: string[] = []
    router.guard((key) => {
      seen.push(key)
      if (key === 'GET /closed/:id') throw new LocalError(423, 'locked', 'Life OS is locked.')
    })
    router.register('GET', '/open', () => ok('yes'))
    router.register('GET', '/closed/:id', () => ok('no'))
    expect((await router.dispatch({ method: 'GET', path: '/open?x=1' }, base)).status).toBe(200)
    expect(await router.dispatch({ method: 'GET', path: '/closed/7' }, base)).toEqual({
      status: 423,
      json: { error: { code: 'locked', message: 'Life OS is locked.' } },
    })
    expect((await router.dispatch({ method: 'GET', path: '/missing' }, base)).status).toBe(501)
    expect(seen).toEqual(['GET /open', 'GET /closed/:id'])
  })

  it('validate throws 422 with fields', async () => {
    const router = new LocalRouter()
    router.register('POST', '/x', (ctx) => ok(validate(z.object({ a: z.object({ b: z.string() }) }), ctx.body)))
    const res = await router.dispatch({ method: 'POST', path: '/x', body: { a: {} } }, base)
    expect(res.status).toBe(422)
    const error = (res.json as { error: { code: string; fields: Record<string, string[]> } }).error
    expect(error.code).toBe('validation_failed')
    expect(Object.keys(error.fields)).toEqual(['a.b'])
    expect(error.fields['a.b']!.length).toBeGreaterThan(0)
  })

  it('maps SQLITE_FULL to 507 storage_full', async () => {
    const router = new LocalRouter()
    router.register('POST', '/x', () => { throw new Error('SQLITE_FULL: database or disk is full') })
    const res = await router.dispatch({ method: 'POST', path: '/x' }, base)
    expect(res.status).toBe(507)
    expect(res.json).toEqual({ error: { code: 'storage_full', message: 'Your device is out of space. Free some space, then try again.' } })
  })

  it('maps the write-side SQLite I/O errors and a QuotaExceededError cause to 507 storage_full', async () => {
    /** Shaped like sqlite-wasm's SQLite3Error: name, resultCode, and the "SQLITE_XXX: sqlite3 result code N: ..." message. */
    const sqliteError = (resultCode: number, codeName: string, cause?: unknown) =>
      Object.assign(new Error(`${codeName}: sqlite3 result code ${resultCode}: disk I/O error`, cause ? { cause } : undefined), {
        name: 'SQLite3Error',
        resultCode,
      })
    const quota = new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    const full = [
      sqliteError(778, 'SQLITE_IOERR_WRITE'),
      sqliteError(1034, 'SQLITE_IOERR_FSYNC'),
      sqliteError(1546, 'SQLITE_IOERR_TRUNCATE'),
      sqliteError(13, 'SQLITE_FULL'),
      // opfs-sahpool: a plain SQLITE_IOERR whose cause the database wrapper found to be a full device.
      sqliteError(10, 'SQLITE_IOERR', quota),
      Object.assign(new Error('SQLITE_IOERR_WRITE: disk I/O error'), { name: 'SQLite3Error' }),
    ]
    const other = [sqliteError(10, 'SQLITE_IOERR'), sqliteError(266, 'SQLITE_IOERR_READ'), sqliteError(14, 'SQLITE_CANTOPEN')]
    for (const [errors, status] of [[full, 507], [other, 500]] as const) {
      for (const thrown of errors) {
        const router = new LocalRouter()
        router.register('POST', '/x', () => { throw thrown })
        expect((await router.dispatch({ method: 'POST', path: '/x' }, base)).status, thrown.message).toBe(status)
      }
    }
  })

  it('maps other errors to a fixed 500 and LocalError to its envelope', async () => {
    const router = new LocalRouter()
    router.register('GET', '/boom', () => { throw new Error('secret journal text') })
    router.register('GET', '/conflict', () => { throw new LocalError(409, 'version_conflict', 'Changed.', undefined, { id: 1 }) })
    const boom = await router.dispatch({ method: 'GET', path: '/boom' }, base)
    expect(boom.status).toBe(500)
    expect(JSON.stringify(boom.json)).not.toContain('secret')
    expect(boom.json).toEqual({ error: { code: 'local_error', message: 'Something went wrong on this device. Try again.' } })
    const conflict = await router.dispatch({ method: 'GET', path: '/conflict' }, base)
    expect(conflict).toEqual({ status: 409, json: { error: { code: 'version_conflict', message: 'Changed.', current: { id: 1 } } } })
  })
})
