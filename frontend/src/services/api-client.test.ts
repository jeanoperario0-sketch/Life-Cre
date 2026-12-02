import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { server } from '@/test/server'
import { ApiError, apiRequest, envelope } from './api-client'

describe('apiRequest', () => {
  it('parses the success envelope with the given schema', async () => {
    server.use(http.get('*/api/v1/thing', () => HttpResponse.json({ data: { n: 3 }, meta: { request_id: 'r1' } })))
    const res = await apiRequest('/thing', { schema: envelope(z.object({ n: z.number() })) })
    expect(res.data.n).toBe(3)
  })

  it('maps the error envelope, including field errors and request id', async () => {
    server.use(
      http.post('*/api/v1/thing', () =>
        HttpResponse.json(
          { error: { code: 'validation_failed', message: 'Some fields need attention.', fields: { email: ['Enter a valid email address.'] }, request_id: 'r2' } },
          { status: 422 },
        ),
      ),
    )
    const error = await apiRequest('/thing', { method: 'POST', body: {} }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 422, code: 'validation_failed', fields: { email: ['Enter a valid email address.'] }, requestId: 'r2' })
  })

  it('reads Retry-After on 429', async () => {
    server.use(
      http.post('*/api/v1/thing', () =>
        HttpResponse.json({ error: { code: 'rate_limited', message: 'Too many attempts.' } }, { status: 429, headers: { 'Retry-After': '42' } }),
      ),
    )
    await expect(apiRequest('/thing', { method: 'POST' })).rejects.toMatchObject({ code: 'rate_limited', retryAfterSeconds: 42 })
  })

  it('sends the CSRF header on state-changing requests after fetching the cookie', async () => {
    let seen: string | null = null
    server.use(
      http.post('*/api/v1/thing', ({ request }) => {
        seen = request.headers.get('X-XSRF-TOKEN')
        return new HttpResponse(null, { status: 204 })
      }),
    )
    await apiRequest('/thing', { method: 'POST' })
    expect(seen).toBe('test-xsrf')
  })

  it('does not send the CSRF header on GET', async () => {
    let seen: string | null = 'unset'
    server.use(
      http.get('*/api/v1/thing', ({ request }) => {
        seen = request.headers.get('X-XSRF-TOKEN')
        return HttpResponse.json({ data: {} })
      }),
    )
    await apiRequest('/thing')
    expect(seen).toBeNull()
  })

  it('turns a network failure into a network_error ApiError', async () => {
    server.use(http.get('*/api/v1/thing', () => HttpResponse.error()))
    await expect(apiRequest('/thing')).rejects.toMatchObject({ status: 0, code: 'network_error' })
  })

  it('rejects payloads that break the contract instead of rendering them', async () => {
    server.use(http.get('*/api/v1/thing', () => HttpResponse.json({ data: { n: 'three' } })))
    await expect(apiRequest('/thing', { schema: envelope(z.object({ n: z.number() })) })).rejects.toMatchObject({ code: 'contract_mismatch' })
  })

  it('uses a generic message when a 500 has no envelope', async () => {
    server.use(http.get('*/api/v1/thing', () => new HttpResponse('<html>oops</html>', { status: 500 })))
    await expect(apiRequest('/thing')).rejects.toMatchObject({ code: 'server_error', message: 'Something went wrong on our side. Try again.' })
  })
})
