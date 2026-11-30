import { inferAttachmentScope } from '../../../../utils/attachments'
import { requireIzin } from '../../../../utils/auth'
import { portablePhotos } from '../../../../utils/portable'
import { readData, writeData } from '../../../../utils/store'

/** Jadikan foto ini foto utama (tampil di daftar Aloptama Portable). */
export default defineEventHandler(async (event) => {
  await requireIzin(event, 'aset.ubah')
  const id = getRouterParam(event, 'id') || ''
  const fotoId = getRouterParam(event, 'fotoId')
  const data = await readData()
  const asset = data.assets.find(item => item.id === id && item.portable)
  if (!asset) throw createError({ statusCode: 404, statusMessage: 'Aloptama portable tidak ditemukan' })
  if (!data.documents.some(doc => doc.id === fotoId && doc.assetId === id && inferAttachmentScope(doc) === 'PORTABLE')) {
    throw createError({ statusCode: 404, statusMessage: 'Foto tidak ditemukan' })
  }
  asset.portableCoverPhotoId = fotoId
  asset.updatedAt = new Date().toISOString()
  await writeData(data)
  return portablePhotos(data, asset)
})
