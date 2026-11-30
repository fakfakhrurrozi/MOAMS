import { requireIzin } from '../../utils/auth'
import { deleteAttachmentRecords } from '../../utils/document-records'
import { kickDriveSync } from '../../utils/drive-sync'
import { maintenanceAttachments } from '../../utils/maintenance-records'
import { syncSensorReplacements } from '../../utils/sensor-replacements'
import { syncSparePartUsage } from '../../utils/spare-parts'
import { readData, writeData } from '../../utils/store'

export default defineEventHandler(async (event) => {
  await requireIzin(event, 'hapus')
  const data = await readData()
  const id = getRouterParam(event, 'id') || ''
  const index = data.maintenance.findIndex(item => item.id === id)
  if (index === -1) throw createError({ statusCode: 404, statusMessage: 'Maintenance tidak ditemukan' })

  const { photos, documents } = maintenanceAttachments(data, id)
  const removableIds = new Set([...photos, ...documents].map(item => item.id))
  const lama = data.maintenance[index]!
  syncSensorReplacements(data, lama, null)
  syncSparePartUsage(data, lama, null)
  data.maintenance.splice(index, 1)
  data.documents = data.documents.filter(item => !removableIds.has(item.id))
  await writeData(data)
  await deleteAttachmentRecords(event, [...photos, ...documents])
  if (documents.length) kickDriveSync()
  return { ok: true, id: lama.id }
})
