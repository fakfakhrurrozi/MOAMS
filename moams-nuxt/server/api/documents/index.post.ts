import { requireIzin } from '../../utils/auth'
import { readData, writeData } from '../../utils/store'
import { assertCatalogValue } from '../../utils/catalogs'
import { syncPrimaryAttachment } from '../../utils/attachments'
import type { AssetDocument, DocumentAttachment } from '../../utils/types'
import { deleteDocumentFile, multipartFields, saveDocumentFile } from '../../utils/document-files'
import { normalizeAttachmentLink } from '~~/shared/attachment-links'
import { kickDriveSync, sendDocumentsToDrive } from '../../utils/drive-sync'

export default defineEventHandler(async (event) => {
  await requireIzin(event, 'dokumen.ubah')
  const { fields, files } = await multipartFields(event)
  const data = await readData()

  // Aset boleh dikosongkan: dokumen tanpa aset adalah arsip umum, misalnya
  // regulasi atau notula yang tidak terikat pada satu aloptama.
  const assetId = (fields.assetId || '').trim()
  if (assetId && !data.assets.some(item => item.id === assetId)) {
    throw createError({ statusCode: 400, statusMessage: 'Aset tidak ditemukan' })
  }
  assertCatalogValue(data.catalogs, 'DOCUMENT_CATEGORY', fields.category, 'Kategori dokumen')
  if (!fields.title?.trim()) throw createError({ statusCode: 400, statusMessage: 'Judul dokumen wajib diisi' })

  const externalUrlInput = fields.externalUrl?.trim() || ''
  if (!files.length && !externalUrlInput) {
    throw createError({ statusCode: 400, statusMessage: 'Pilih berkas dari komputer atau isi tautan dokumen' })
  }

  let link: ReturnType<typeof normalizeAttachmentLink> | undefined
  if (externalUrlInput) {
    try {
      link = normalizeAttachmentLink(externalUrlInput, fields.title)
    } catch (error: any) {
      throw createError({ statusCode: 400, statusMessage: error?.message || 'Tautan dokumen tidak valid' })
    }
  }

  const id = crypto.randomUUID()
  const attachments: DocumentAttachment[] = []
  try {
    for (const file of files) {
      const stored = await saveDocumentFile(event, file)
      attachments.push({ id: crypto.randomUUID(), ...stored, uploadedAt: new Date().toISOString() })
    }
  } catch (error) {
    // Berkas yang sudah sempat tersimpan dibuang lagi agar tidak ada yatim.
    for (const item of attachments) await deleteDocumentFile(event, item.storedFileName)
    throw error
  }

  const item = syncPrimaryAttachment<AssetDocument>({
    id,
    assetId,
    scope: 'GENERAL',
    relatedId: '',
    kind: 'DOCUMENT',
    category: fields.category || 'OTHER',
    title: fields.title.trim(),
    fileUrl: attachments.length ? `/api/files/${id}` : link!.url,
    description: fields.description?.trim() || '',
    ...(link ? { externalUrl: link.url, linkProvider: link.provider } : {}),
    createdAt: new Date().toISOString().slice(0, 10),
    updatedAt: new Date().toISOString()
  } as AssetDocument, attachments)

  try {
    data.documents.push(item)
    await writeData(data)
  } catch (error) {
    for (const berkas of attachments) await deleteDocumentFile(event, berkas.storedFileName)
    throw error
  }
  const drive = await sendDocumentsToDrive([item.id])
  return { ...item, drive }
})
