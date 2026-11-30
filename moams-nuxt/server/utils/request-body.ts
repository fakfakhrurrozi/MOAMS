import { getHeader, readBody } from 'h3'
import type { H3Event } from 'h3'
import { parseMultipartPayload } from './file-storage'

export async function readStructuredBody<T extends Record<string, any>>(event: H3Event) {
  const contentType = (getHeader(event, 'content-type') || '').toLowerCase()
  if (contentType.includes('multipart/form-data')) {
    const { payload, filesByField } = await parseMultipartPayload<T>(event)
    return { payload, filesByField, multipart: true as const }
  }
  return {
    payload: await readBody<T>(event),
    filesByField: {} as Record<string, any[]>,
    multipart: false as const
  }
}
