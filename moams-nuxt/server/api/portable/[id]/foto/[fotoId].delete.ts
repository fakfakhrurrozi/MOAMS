import { inferAttachmentScope } from '../../../../utils/attachments'
import { requireIzin } from '../../../../utils/auth'
import { deleteAttachmentRecords } from '../../../../utils/document-records'
import { portablePhotos } from '../../../../utils/portable'
import { readData, writeData } from '../../../../utils/store'

export default defineEventHandler(async (event) => {
  await requireIzin(event, 'hapus')
  const id = getRouterParam(event, 'id') || ''
  const fotoId = getRouterParam(event, 'fotoId')
  const data = await readData()
  const asset = data.assets.find(item => item.id === id && item.portable)
  if (!asset) throw createError({ statusCode: 404, statusMessage: 'Aloptama portable tidak ditemukan' })
  const foto = data.documents.find(doc => doc.id === fotoId && doc.assetId === id && inferAttachmentScope(doc) === 'PORTABLE')
  if (!foto) throw createError({ statusCode: 404, statusMessage: 'Foto tidak ditemukan' })
  data.documents = data.documents.filter(doc => doc.id !== fotoId)
  if (asset.portableCoverPhotoId === fotoId) delete asset.portableCoverPhotoId
  await writeData(data)
  await deleteAttachmentRecords(event, [foto])
  return portablePhotos(data, asset)
})
