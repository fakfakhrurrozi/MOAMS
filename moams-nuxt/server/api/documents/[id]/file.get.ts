import { createReadStream } from 'node:fs'
import { access } from 'node:fs/promises'
import { sendStream, setResponseHeader } from 'h3'
import { requireUser } from '../../../utils/auth'
import { documentFilePath } from '../../../utils/document-files'
import { readData } from '../../../utils/store'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const data = await readData()
  const id = getRouterParam(event, 'id') || ''
  const document = data.documents.find(item => item.id === id)
  if (!document?.storedFileName) throw createError({ statusCode: 404, statusMessage: 'Berkas dokumen tidak ditemukan' })
  const path = documentFilePath(event, document.storedFileName)
  await access(path).catch(() => { throw createError({ statusCode: 404, statusMessage: 'Berkas dokumen tidak ditemukan di server' }) })
  const safeName = (document.originalFileName || document.title).replace(/["\r\n]/g, '_')
  setResponseHeader(event, 'Content-Type', document.mimeType || 'application/octet-stream')
  setResponseHeader(event, 'Content-Disposition', `inline; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`)
  setResponseHeader(event, 'Cache-Control', 'private, max-age=300')
  return sendStream(event, createReadStream(path))
})
