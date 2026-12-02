import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse } from 'yaml'

/**
 * Loads response examples from the API contract (docs/api/openapi.yaml), so tests use
 * the documented payloads instead of hand-made data.
 */
type Spec = {
  paths: Record<string, Record<string, { responses: Record<string, { content?: Record<string, { example?: unknown }>; $ref?: string }> }>>
  components: { responses: Record<string, { content: Record<string, { example?: unknown }> }> }
}

const specPath = resolve(import.meta.dirname, '../../../docs/api/openapi.yaml')
export const spec = parse(readFileSync(specPath, 'utf8')) as Spec

export function contractExample<T = unknown>(path: string, method: string, status: string): T {
  const response = (spec.paths[path]?.[method] as { responses?: Record<string, { content?: Record<string, { example?: unknown }>; $ref?: string }> } | undefined)?.responses?.[status]
  if (!response) throw new Error(`No ${method.toUpperCase()} ${path} ${status} in contract`)
  if (response.$ref) {
    const name = response.$ref.split('/').pop()!
    return spec.components.responses[name].content['application/json'].example as T
  }
  const example = response.content?.['application/json']?.example
  if (example === undefined) throw new Error(`No example for ${method.toUpperCase()} ${path} ${status}`)
  return structuredClone(example) as T
}
