import { requireIzin } from '../../utils/auth'
import { deleteAttachmentRecords } from '../../utils/document-records'
import { kickDriveSync } from '../../utils/drive-sync'
import { readData, writeData } from '../../utils/store'

export default defineEventHandler(async (event) => {
  await requireIzin(event, 'hapus')
  const data = await readData()
  const id = getRouterParam(event, 'id') || ''
  const index = data.calibration.findIndex(item => item.id === id)
  if (index === -1) throw createError({ statusCode: 404, statusMessage: 'Kalibrasi tidak ditemukan' })

  const lampiran = data.documents.filter(item => item.scope === 'CALIBRATION' && item.relatedId === id)
  const idLampiran = new Set(lampiran.map(item => item.id))
  data.calibration.splice(index, 1)
  data.documents = data.documents.filter(item => !idLampiran.has(item.id))
  await writeData(data)
  await deleteAttachmentRecords(event, lampiran)
  if (lampiran.length) kickDriveSync()
  return { ok: true, id }
})
