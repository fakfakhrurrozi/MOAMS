import { requireIzin } from '../../utils/auth'
import { documentAttachments, inferAttachmentScope } from '../../utils/attachments'
import { deleteDocumentFile } from '../../utils/document-files'
import { kickDriveSync } from '../../utils/drive-sync'
import { readData, writeData } from '../../utils/store'

export default defineEventHandler(async (event) => {
  await requireIzin(event, 'hapus')
  const data = await readData()
  const id = getRouterParam(event, 'id') || ''
  const index = data.documents.findIndex(item => item.id === id)
  if (index === -1) throw createError({ statusCode: 404, statusMessage: 'Dokumen tidak ditemukan' })
  const document = data.documents[index]!
  if (inferAttachmentScope(document) !== 'GENERAL') {
    throw createError({ statusCode: 403, statusMessage: 'Dokumen ini hanya dapat dihapus dari halaman sumbernya' })
  }
  data.documents.splice(index, 1)
  await writeData(data)
  // Dokumen dapat memuat banyak berkas; semuanya ikut dibuang.
  for (const berkas of documentAttachments(document)) await deleteDocumentFile(event, berkas.storedFileName)
  // Berkas di Google Drive ikut dibuang ke Sampah.
  kickDriveSync()
  return { deleted: true }
})
