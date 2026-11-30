import { readMultipartFormData } from 'h3'
import type { H3Event, MultiPartData } from 'h3'
import { attachmentBuckets } from './attachments'
import { deleteStoredFile, maximumUploadSize, saveUploadedFile, storedFilePath } from './file-storage'

export const maximumDocumentSize = maximumUploadSize

export function documentFilePath(event: Parameters<typeof storedFilePath>[0], storedFileName: string) {
  return storedFilePath(event, attachmentBuckets.GENERAL_DOCUMENT, storedFileName)
}

export async function saveDocumentFile(event: Parameters<typeof saveUploadedFile>[0], file?: Parameters<typeof saveUploadedFile>[2]) {
  return saveUploadedFile(event, attachmentBuckets.GENERAL_DOCUMENT, file)
}

export async function deleteDocumentFile(event: Parameters<typeof deleteStoredFile>[0], storedFileName?: string) {
  return deleteStoredFile(event, attachmentBuckets.GENERAL_DOCUMENT, storedFileName)
}

/**
 * Membaca form multipart halaman Documents. Form dikirim sebagai field
 * teks biasa (assetId, category, title, ...) dengan satu berkas opsional
 * bernama "file". Bentuk lama berupa satu part JSON bernama "payload"
 * tetap didukung agar pemanggil lama tidak rusak.
 */
export async function multipartFields(event: H3Event) {
  const parts = await readMultipartFormData(event)
  const fields: Record<string, string> = {}
  // Satu form boleh membawa beberapa berkas sekaligus. Pemanggil lama tetap
  // memakai `file`, yang kini berarti berkas pertama.
  const files: MultiPartData[] = []

  for (const part of parts || []) {
    if (!part.name) continue
    if (part.filename !== undefined) {
      if ((part.name === 'file' || part.name === 'files') && part.data?.length) files.push(part)
      continue
    }
    const teks = part.data?.toString('utf-8') ?? ''
    // Field bernama sama yang dikirim berkali-kali digabung dengan koma,
    // dipakai untuk daftar id berkas yang hendak dihapus.
    fields[part.name] = fields[part.name] ? `${fields[part.name]},${teks}` : teks
  }
  const file = files[0]

  if (fields.payload) {
    try {
      const parsed = JSON.parse(fields.payload) as Record<string, unknown>
      for (const [key, value] of Object.entries(parsed)) fields[key] = String(value ?? '')
    } catch {
      throw createError({ statusCode: 400, statusMessage: 'Payload multipart tidak valid' })
    }
  }

  return { fields, file, files }
}
