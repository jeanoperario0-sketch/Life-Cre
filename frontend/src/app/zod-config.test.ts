import { config } from 'zod'
import { describe, expect, it } from 'vitest'

describe('Zod under the CSP', () => {
  it('never compiles code with new Function, which the CSP blocks', async () => {
    expect(config().jitless).not.toBe(true)
    await import('./zod-config')
    expect(config().jitless).toBe(true)
  })
})
