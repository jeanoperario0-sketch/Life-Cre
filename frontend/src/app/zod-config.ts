import { config } from 'zod'

/**
 * The built page's CSP has no 'unsafe-eval'. Zod would otherwise probe `new Function` the first time it parses,
 * which the browser blocks and reports as a CSP violation. Imported first in main.tsx, before any schema runs.
 */
config({ jitless: true })
