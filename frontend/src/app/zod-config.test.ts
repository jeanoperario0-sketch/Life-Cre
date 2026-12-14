import { readFileSync } from 'node:fs'
import path from 'node:path'
import { config } from 'zod'
import { describe, expect, it } from 'vitest'

describe('Zod under the CSP', () => {
  it('never compiles code with new Function, which the CSP blocks', async () => {
    expect(config().jitless).not.toBe(true)
    await import('./zod-config')
    expect(config().jitless).toBe(true)
  })

  it('runs before any other module of the app, so no schema is built first', () => {
    const main = readFileSync(path.resolve(process.cwd(), 'src/main.tsx'), 'utf8')
    const firstImport = main.split('\n').find((line) => line.startsWith('import '))
    expect(firstImport).toBe("import '@/app/zod-config'")
  })
})
