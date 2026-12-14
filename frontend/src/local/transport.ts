import type { ApiTransport } from '@/services/api-client'
import type { LocalClient } from './client'

export interface UploadedFile {
  name: string
  type: string
  bytes: Uint8Array
}
export interface FormBody {
  fields: Record<string, string>
  files: UploadedFile[]
}

async function formToBody(form: FormData): Promise<FormBody> {
  const fields: Record<string, string> = {}
  const files: UploadedFile[] = []
  for (const [key, value] of form.entries()) {
    if (typeof value === 'string') fields[key] = value
    else files.push({ name: value.name, type: value.type, bytes: new Uint8Array(await value.arrayBuffer()) })
  }
  return { fields, files }
}

const abortError = () => new DOMException('The operation was aborted.', 'AbortError')
const API_PREFIX = '/api/v1'

/** Sends requests to the worker by structured clone: no JSON round trip, so binary bodies and results pass intact. */
export function localTransport(client: LocalClient): ApiTransport {
  return async ({ method, path, body, signal, rawPath }) => {
    if (signal?.aborted) throw abortError()
    const localPath = rawPath && path.startsWith(API_PREFIX) ? path.slice(API_PREFIX.length) : path
    const payload = body instanceof FormData ? await formToBody(body) : body
    if (signal?.aborted) throw abortError()
    const answer = client.request({ method, path: localPath, body: payload })
    if (!signal) return answer
    return new Promise((resolve, reject) => {
      const onAbort = () => reject(abortError())
      signal.addEventListener('abort', onAbort, { once: true })
      answer.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort))
    })
  }
}
