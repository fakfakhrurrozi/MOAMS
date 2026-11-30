import type { AssetDocument, AttachmentKind, AttachmentScope, DocumentAttachment, DriveFileFields } from './types'

export const attachmentBuckets = {
  GENERAL_DOCUMENT: 'general-documents',
  MAINTENANCE_DOCUMENT: 'maintenance-documents',
  MAINTENANCE_PHOTO: 'maintenance-photos',
  CALIBRATION_DOCUMENT: 'calibration-documents',
  PORTABLE_PHOTO: 'portable-photos'
} as const

export type AttachmentBucket = typeof attachmentBuckets[keyof typeof attachmentBuckets]

export function attachmentFileUrl(id: string) {
  return `/api/files/${id}`
}

export function attachmentScopeLabel(scope: AttachmentScope, kind: AttachmentKind) {
  if (scope === 'MAINTENANCE' && kind === 'PHOTO') return 'Foto Maintenance'
  if (scope === 'MAINTENANCE') return 'Dokumen Maintenance'
  if (scope === 'CALIBRATION') return 'Dokumen Kalibrasi'
  if (scope === 'PORTABLE') return 'Foto Aloptama Portable'
  return 'Dokumen Umum'
}

export function inferAttachmentKind(document: Partial<AssetDocument>): AttachmentKind {
  if (document.kind) return document.kind
  if (document.mimeType?.toLowerCase().startsWith('image/')) return 'PHOTO'
  return 'DOCUMENT'
}

export function inferAttachmentScope(document: Partial<AssetDocument>): AttachmentScope {
  return document.scope || 'GENERAL'
}

export function inferAttachmentBucket(document: Partial<AssetDocument>): AttachmentBucket {
  if (document.storageBucket) return document.storageBucket as AttachmentBucket
  const scope = inferAttachmentScope(document)
  const kind = inferAttachmentKind(document)
  if (scope === 'MAINTENANCE') return kind === 'PHOTO' ? attachmentBuckets.MAINTENANCE_PHOTO : attachmentBuckets.MAINTENANCE_DOCUMENT
  if (scope === 'CALIBRATION') return attachmentBuckets.CALIBRATION_DOCUMENT
  if (scope === 'PORTABLE') return attachmentBuckets.PORTABLE_PHOTO
  return attachmentBuckets.GENERAL_DOCUMENT
}

export function filterAttachments(
  documents: AssetDocument[],
  scope: AttachmentScope,
  relatedId: string,
  kind?: AttachmentKind
) {
  return documents.filter((item) =>
    inferAttachmentScope(item) === scope &&
    item.relatedId === relatedId &&
    (!kind || inferAttachmentKind(item) === kind)
  )
}

/**
 * Daftar berkas sebuah dokumen dalam satu bentuk yang seragam.
 *
 * Dokumen lama hanya menyimpan satu berkas pada field `storedFileName` dan
 * kawan-kawannya. Fungsi ini menyusunnya menjadi satu entri lampiran, sehingga
 * seluruh kode baru cukup memakai bentuk array tanpa perlu tahu umur datanya.
 */
const DRIVE_FIELDS = ['driveStatus', 'drivePendingSince', 'driveFileId', 'driveUrl', 'driveFolderPath', 'driveUploadedAt', 'driveAttempts', 'driveError', 'driveLastAttemptAt'] as const

function driveFieldsOf(source: Partial<DriveFileFields>) {
  return Object.fromEntries(DRIVE_FIELDS.filter(key => source[key] !== undefined).map(key => [key, source[key]])) as Partial<DriveFileFields>
}

export function documentAttachments(document: Partial<AssetDocument>): DocumentAttachment[] {
  const list = Array.isArray(document.attachments) ? [...document.attachments] : []
  if (document.storedFileName && !list.some(item => item.storedFileName === document.storedFileName)) {
    list.unshift({
      id: `utama-${document.id || 'dokumen'}`,
      storedFileName: document.storedFileName,
      originalFileName: document.originalFileName,
      mimeType: document.mimeType,
      fileSize: document.fileSize,
      storageBucket: document.storageBucket,
      uploadedAt: document.createdAt,
      ...driveFieldsOf(document)
    })
  }
  return list
}

/**
 * Menyalin berkas pertama ke field berkas tunggal. Endpoint unduhan lama,
 * penyaji, dan halaman lain masih membaca field itu, jadi keduanya dijaga
 * tetap sinkron alih-alih diubah serentak.
 */
export function syncPrimaryAttachment<T extends Partial<AssetDocument>>(document: T, attachments: DocumentAttachment[]): T {
  const primary = attachments[0]
  return {
    ...document,
    attachments,
    storedFileName: primary?.storedFileName,
    originalFileName: primary?.originalFileName,
    mimeType: primary?.mimeType,
    fileSize: primary?.fileSize,
    storageBucket: primary?.storageBucket,
    ...Object.fromEntries(DRIVE_FIELDS.map(key => [key, primary?.[key]]))
  }
}
