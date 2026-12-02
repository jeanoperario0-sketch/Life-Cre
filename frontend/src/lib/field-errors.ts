import { errorMessage } from '@/components/shared/states'
import { ApiError } from '@/services/api-client'

/** Maps an API error to field messages; nested indexes (answers.0.question) collapse to the field name. */
export function fieldErrors(error: unknown): Record<string, string> {
  if (error instanceof ApiError && error.fields) return Object.fromEntries(Object.entries(error.fields).map(([k, v]) => [k.replace(/\.\d+(\.\w+)?$/, ''), v[0]]))
  if (error instanceof ApiError && error.code === 'version_conflict') return { form: 'This changed on another device. Reload to see the latest version.' }
  return { form: errorMessage(error) }
}
