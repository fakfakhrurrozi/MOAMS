import { requireIzin } from '../../utils/auth'
import { documentAttachments, inferAttachmentScope, syncPrimaryAttachment } from '../../utils/attachments'
import { assertCatalogValue } from '../../utils/catalogs'
import type { DocumentAttachment } from '../../utils/types'
import { deleteDocumentFile, multipartFields, saveDocumentFile } from '../../utils/document-files'
import { kickDriveSync, sendDocumentsToDrive } from '../../utils/drive-sync'
import { readData, writeData } from '../../utils/store'
import { normalizeAttachmentLink } from '~~/shared/attachment-links'

export default defineEventHandler(async (event) => {
  await requireIzin(event, 'dokumen.ubah')
  const data = await readData()
  const id = getRouterParam(event, 'id') || ''
  const index = data.documents.findIndex(item => item.id === id)
  if (index === -1) throw createError({ statusCode: 404, statusMessage: 'Dokumen tidak ditemukan' })
  if (inferAttachmentScope(data.documents[index]!) !== 'GENERAL') {
    throw createError({ statusCode: 403, statusMessage: 'Dokumen ini hanya dapat dikelola dari halaman sumbernya' })
  }

  const { fields, files } = await multipartFields(event)
  const assetId = (fields.assetId || '').trim()
  if (assetId && !data.assets.some(item => item.id === assetId)) {
    throw createError({ statusCode: 400, statusMessage: 'Aset tidak ditemukan' })
  }
  assertCatalogValue(data.catalogs, 'DOCUMENT_CATEGORY', fields.category, 'Kategori dokumen')
  if (!fields.title?.trim()) throw createError({ statusCode: 400, statusMessage: 'Judul dokumen wajib diisi' })

  const previous = data.documents[index]!
  const externalUrlInput = fields.externalUrl?.trim() || ''
  let link: ReturnType<typeof normalizeAttachmentLink> | undefined
  if (externalUrlInput) {
    try {
      link = normalizeAttachmentLink(externalUrlInput, fields.title)
    } catch (error: any) {
      throw createError({ statusCode: 400, statusMessage: error?.message || 'Tautan dokumen tidak valid' })
    }
  }

  // Tiga perlakuan berkas saat mengedit, dipilih pengguna secara sadar:
  //   'tambah'  -> berkas lama dipertahankan, berkas baru ditambahkan
  //   'ganti'   -> seluruh berkas lama dibuang, diganti berkas baru
  // ditambah penghapusan per berkas lewat daftar id pada `hapusBerkas`.
  const modeBerkas = fields.modeBerkas === 'ganti' ? 'ganti' : 'tambah'
  const idDihapus = new Set((fields.hapusBerkas || '').split(',').map(v => v.trim()).filter(Boolean))
  const lama = documentAttachments(previous)

  const dibuang: DocumentAttachment[] = []
  let dipertahankan: DocumentAttachment[] = []
  if (link) {
    // Dokumen tautan tidak menyimpan berkas.
    dibuang.push(...lama)
  } else if (modeBerkas === 'ganti' && files.length) {
    dibuang.push(...lama)
  } else {
    for (const berkas of lama) (idDihapus.has(berkas.id) ? dibuang : dipertahankan).push(berkas)
  }

  const baru: DocumentAttachment[] = []
  try {
    if (!link) {
      for (const file of files) {
        const stored = await saveDocumentFile(event, file)
        baru.push({ id: crypto.randomUUID(), ...stored, uploadedAt: new Date().toISOString() })
      }
    }
  } catch (error) {
    for (const berkas of baru) await deleteDocumentFile(event, berkas.storedFileName)
    throw error
  }

  const attachments = [...dipertahankan, ...baru]
  if (!link && !attachments.length) {
    for (const berkas of baru) await deleteDocumentFile(event, berkas.storedFileName)
    throw createError({
      statusCode: 400,
      statusMessage: 'Dokumen harus memiliki minimal satu berkas atau sebuah tautan'
    })
  }

  data.documents[index] = syncPrimaryAttachment({
    ...previous,
    assetId,
    scope: 'GENERAL',
    relatedId: '',
    kind: 'DOCUMENT',
    category: fields.category,
    title: fields.title.trim(),
    description: fields.description?.trim() || '',
    ...(link
      ? { externalUrl: link.url, linkProvider: link.provider }
      : { externalUrl: undefined, linkProvider: undefined }),
    fileUrl: attachments.length ? `/api/files/${id}` : link!.url,
    updatedAt: new Date().toISOString()
  }, attachments)

  try {
    await writeData(data)
    for (const berkas of dibuang) await deleteDocumentFile(event, berkas.storedFileName)
  } catch (error) {
    for (const berkas of baru) await deleteDocumentFile(event, berkas.storedFileName)
    throw error
  }
  const drive = await sendDocumentsToDrive(baru.length ? [id!] : [])
  // Berkas yang diganti/dihapus dari dokumen ini dibuang dari Drive di latar belakang.
  if (dibuang.length) kickDriveSync()
  return { ...data.documents[index], drive }
})
