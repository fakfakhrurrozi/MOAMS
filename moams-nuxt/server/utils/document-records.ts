import { basename, extname } from 'node:path'
import type { H3Event, MultiPartData } from 'h3'
import { attachmentFileUrl, inferAttachmentBucket, type AttachmentBucket } from './attachments'
import { deleteStoredFile, saveUploadedFile } from './file-storage'
import type { AssetDocument, AttachmentKind, AttachmentScope } from './types'
import { normalizeAttachmentLink } from '~~/shared/attachment-links'

function titleFromFileName(fileName: string) {
  return basename(fileName, extname(fileName)).replace(/[_-]+/g, ' ').trim() || 'Lampiran'
}

export async function createAttachmentRecords(
  event: H3Event,
  options: {
    assetId: string
    scope: AttachmentScope
    relatedId: string
    kind: AttachmentKind
    bucket: AttachmentBucket
    files: MultiPartData[]
    description?: string
  }
) {
  const created: AssetDocument[] = []
  try {
    for (const file of options.files) {
      const stored = await saveUploadedFile(event, options.bucket, file)
      const id = crypto.randomUUID()
      created.push({
        id,
        assetId: options.assetId,
        scope: options.scope,
        relatedId: options.relatedId,
        kind: options.kind,
        category: '',
        title: titleFromFileName(stored.originalFileName || file.filename || ''),
        description: options.description || '',
        ...stored,
        fileUrl: attachmentFileUrl(id),
        createdAt: new Date().toISOString().slice(0, 10),
        updatedAt: new Date().toISOString()
      })
    }
    return created
  } catch (error) {
    await Promise.all(created.map(item => deleteStoredFile(event, options.bucket, item.storedFileName)))
    throw error
  }
}

/**
 * Membuat lampiran berupa tautan (mis. Google Docs/Drive) tanpa berkas
 * tersimpan. Dipakai berdampingan dengan createAttachmentRecords pada
 * form maintenance dan kalibrasi.
 */
export function createAttachmentLinkRecords(
  options: {
    assetId: string
    scope: AttachmentScope
    relatedId: string
    kind: AttachmentKind
    links: string[]
  }
) {
  const created: AssetDocument[] = []
  for (const rawLink of options.links) {
    if (!String(rawLink || '').trim()) continue
    let link: ReturnType<typeof normalizeAttachmentLink>
    try {
      link = normalizeAttachmentLink(rawLink)
    } catch (error: any) {
      throw createError({ statusCode: 400, statusMessage: error?.message || 'Tautan lampiran tidak valid' })
    }
    created.push({
      id: crypto.randomUUID(),
      assetId: options.assetId,
      scope: options.scope,
      relatedId: options.relatedId,
      kind: options.kind,
      category: '',
      title: link.suggestedTitle,
      description: '',
      externalUrl: link.url,
      linkProvider: link.provider,
      fileUrl: link.url,
      createdAt: new Date().toISOString().slice(0, 10),
      updatedAt: new Date().toISOString()
    })
  }
  return created
}

export async function deleteAttachmentRecords(event: H3Event, documents: AssetDocument[]) {
  await Promise.all(documents.map((item) => deleteStoredFile(event, inferAttachmentBucket(item), item.storedFileName)))
}
