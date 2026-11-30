import { attachmentBuckets } from '../../../../utils/attachments'
import { requireIzin } from '../../../../utils/auth'
import { createAttachmentRecords, deleteAttachmentRecords } from '../../../../utils/document-records'
import { parseMultipartPayload } from '../../../../utils/file-storage'
import { portablePhotos } from '../../../../utils/portable'
import { readData, writeData } from '../../../../utils/store'

const MAKS_FOTO = 12
const EKSTENSI = /\.(jpe?g|png|webp|heic|heif)$/i

/** Unggah foto alat portable (field "photos", boleh beberapa). Foto disimpan di server. */
export default defineEventHandler(async (event) => {
  await requireIzin(event, 'aset.ubah')
  const id = getRouterParam(event, 'id')!
  const { filesByField } = await parseMultipartPayload(event)
  const files = (filesByField.photos || []).filter(file => file.filename)
  if (!files.length) throw createError({ statusCode: 400, statusMessage: 'Pilih foto yang akan diunggah' })
  for (const file of files) {
    if (!EKSTENSI.test(file.filename || '') && !String(file.type || '').startsWith('image/')) {
      throw createError({ statusCode: 400, statusMessage: `${file.filename} bukan berkas foto (JPG, PNG, WEBP, HEIC)` })
    }
  }
  const awal = await readData()
  const asset = awal.assets.find(item => item.id === id && item.portable)
  if (!asset) throw createError({ statusCode: 404, statusMessage: 'Aloptama portable tidak ditemukan' })
  if (portablePhotos(awal, asset).length + files.length > MAKS_FOTO) {
    throw createError({ statusCode: 400, statusMessage: `Maksimal ${MAKS_FOTO} foto per alat` })
  }
  const created = await createAttachmentRecords(event, {
    assetId: id, scope: 'PORTABLE', relatedId: id, kind: 'PHOTO', bucket: attachmentBuckets.PORTABLE_PHOTO, files
  })
  try {
    const data = await readData()
    data.documents.push(...created)
    await writeData(data)
    const baru = data.assets.find(item => item.id === id)!
    return portablePhotos(data, baru)
  } catch (error) {
    await deleteAttachmentRecords(event, created)
    throw error
  }
})
