import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { basename, extname, resolve } from 'node:path'
import { readMultipartFormData } from 'h3'
import type { H3Event, MultiPartData } from 'h3'
import { attachmentBuckets, type AttachmentBucket } from './attachments'
import { driveEnabled } from './google-drive'

// Disamakan dengan client_max_body_size pada Nginx di VM (20m). Bila keduanya
// berbeda, berkas di antara kedua angka itu ditolak Nginx dengan galat 413
// mentah sebelum aplikasi sempat memberi pesan yang bisa dimengerti pengguna.
export const maximumUploadSize = 20 * 1024 * 1024

function uploadRoot(event: H3Event) {
  return resolve(process.cwd(), useRuntimeConfig(event).documentUploadDir)
}

export function storedFilePath(event: H3Event, bucket: AttachmentBucket, storedFileName: string) {
  return resolve(uploadRoot(event), bucket, basename(storedFileName))
}

export async function saveUploadedFile(event: H3Event, bucket: AttachmentBucket, file?: MultiPartData) {
  if (!file?.filename || !file.data?.length) {
    throw createError({ statusCode: 400, statusMessage: 'Pilih berkas yang akan diunggah' })
  }
  if (file.data.length > maximumUploadSize) {
    throw createError({ statusCode: 413, statusMessage: 'Ukuran berkas maksimal 20 MB' })
  }

  const extension = extname(file.filename).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 12)
  const storedFileName = `${crypto.randomUUID()}${extension}`
  const directory = resolve(uploadRoot(event), bucket)
  await mkdir(directory, { recursive: true })
  await writeFile(storedFilePath(event, bucket, storedFileName), file.data, { flag: 'wx' })
  // Dokumen dikirim ke Google Drive oleh drive-sync.ts; foto maintenance dan foto portable tetap di
  // server (ditampilkan langsung sebagai gambar, sedangkan berkas Drive dibuka lewat tautan Drive).
  const keDrive = driveEnabled() && bucket !== attachmentBuckets.MAINTENANCE_PHOTO && bucket !== attachmentBuckets.PORTABLE_PHOTO
  return {
    storedFileName,
    originalFileName: basename(file.filename),
    mimeType: file.type || 'application/octet-stream',
    fileSize: file.data.length,
    storageBucket: bucket,
    ...(keDrive ? { driveStatus: 'pending' as const, drivePendingSince: new Date().toISOString() } : {})
  }
}

export async function deleteStoredFile(event: H3Event, bucket: AttachmentBucket, storedFileName?: string) {
  if (!storedFileName) return
  await unlink(storedFilePath(event, bucket, storedFileName)).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
  })
}

export async function parseMultipartPayload<T extends Record<string, any>>(event: H3Event) {
  const parts = await readMultipartFormData(event)
  const payloadPart = parts?.find(part => part.name === 'payload')
  let payload = {} as T
  if (payloadPart?.data?.length) {
    try {
      payload = JSON.parse(payloadPart.data.toString('utf-8')) as T
    } catch {
      throw createError({ statusCode: 400, statusMessage: 'Payload multipart tidak valid' })
    }
  }
  return {
    payload,
    filesByField: (parts || []).reduce<Record<string, MultiPartData[]>>((acc, part) => {
      if (!part.name || !part.filename) return acc
      ;(acc[part.name] ||= []).push(part)
      return acc
    }, {})
  }
}
