import { createReadStream } from 'node:fs'
import { access } from 'node:fs/promises'
import { sendStream, setResponseHeader } from 'h3'
import { requireUser } from '../../utils/auth'
import { documentAttachments, inferAttachmentBucket } from '../../utils/attachments'
import { storedFilePath } from '../../utils/file-storage'
import { readData } from '../../utils/store'
import { documentFilesWithDrive, loadDriveState } from '../../utils/drive-sync'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const data = await readData()
  const id = getRouterParam(event, 'id') || ''
  const document = data.documents.find(item => item.id === id)
  if (!document) throw createError({ statusCode: 404, statusMessage: 'Berkas tidak ditemukan' })

  // Satu dokumen dapat memuat beberapa berkas; parameter `file` memilih salah
  // satunya, dan tanpa parameter itu yang dikirim adalah berkas pertama.
  const daftar = documentFilesWithDrive(document, await loadDriveState())
  const diminta = String(getQuery(event).file || '').trim()
  const berkas = diminta ? daftar.find(item => item.id === diminta) : daftar[0]
  if (!berkas) throw createError({ statusCode: 404, statusMessage: 'Berkas tidak ditemukan' })

  // Berkas yang sudah dipindah ke Google Drive dibuka langsung di Drive.
  if (berkas.driveStatus === 'uploaded' && berkas.driveUrl) return sendRedirect(event, berkas.driveUrl, 302)

  const bucket = berkas.storageBucket ? berkas.storageBucket as ReturnType<typeof inferAttachmentBucket> : inferAttachmentBucket(document)
  const path = storedFilePath(event, bucket, berkas.storedFileName)
  await access(path).catch(() => { throw createError({ statusCode: 404, statusMessage: 'Berkas tidak ditemukan di server' }) })
  const safeName = (berkas.originalFileName || document.title).replace(/["\r\n]/g, '_')
  setResponseHeader(event, 'Content-Type', berkas.mimeType || 'application/octet-stream')
  setResponseHeader(event, 'Content-Disposition', `inline; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`)
  setResponseHeader(event, 'Cache-Control', 'private, max-age=300')
  return sendStream(event, createReadStream(path))
})
