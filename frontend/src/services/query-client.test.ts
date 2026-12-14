import { describe, expect, it } from 'vitest'
import { ApiError } from './api-client'
import { createQueryClient } from './query-client'

const retry = createQueryClient().getDefaultOptions().queries!.retry as (failureCount: number, error: unknown) => boolean
const answer = (status: number, code: string) => new ApiError({ status, code, message: 'Answer.' })

describe('query retries', () => {
  it('never retries an answer that will not change: 501 not available offline, 507 storage full, 4xx', () => {
    expect(retry(0, answer(501, 'not_available_offline'))).toBe(false)
    expect(retry(0, answer(507, 'storage_full'))).toBe(false)
    expect(retry(0, answer(404, 'not_found'))).toBe(false)
    expect(retry(0, answer(423, 'locked'))).toBe(false)
  })

  it('retries other failures twice: a 500 or 503 from the worker, or a thrown error', () => {
    expect(retry(0, answer(500, 'local_error'))).toBe(true)
    expect(retry(1, answer(503, 'database_unavailable'))).toBe(true)
    expect(retry(2, answer(503, 'database_unavailable'))).toBe(false)
    expect(retry(0, new Error('boom'))).toBe(true)
  })
})
