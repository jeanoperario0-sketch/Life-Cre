import { z } from 'zod'

export const PIN_MESSAGE = 'Use 6 to 12 digits.'
export const PIN_MISMATCH = "The PINs don't match."

/** Same rule as the worker's `isValidPin`; the worker checks again. */
export const pinSchema = z.string().regex(/^\d{6,12}$/, PIN_MESSAGE)
