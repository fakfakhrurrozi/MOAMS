import { requireIzin } from '../../utils/auth'
import { createAttachmentLinkRecords, deleteAttachmentRecords } from '../../utils/document-records'
import { sendDocumentsToDrive } from '../../utils/drive-sync'
import { appendMaintenanceAttachments, createMaintenanceAttachments, mergeMaintenanceRecord, validateMaintenancePayload, type MaintenancePayload } from '../../utils/maintenance-records'
import { readStructuredBody } from '../../utils/request-body'
import { syncSensorReplacements } from '../../utils/sensor-replacements'
import { syncSparePartUsage } from '../../utils/spare-parts'
import { readData, writeData } from '../../utils/store'
import type { MaintenanceLog } from '../../utils/types'

export default defineEventHandler(async (event) => {
  const user = await requireIzin(event, 'maintenance.ubah')
  const { payload, filesByField } = await readStructuredBody<MaintenancePayload>(event)
  const data = await readData()
  const validated = validateMaintenancePayload(data, payload)
  const item: MaintenanceLog = mergeMaintenanceRecord({
    id: crypto.randomUUID(),
    assetId: validated.log.assetId,
    maintenanceDate: validated.log.maintenanceDate,
    maintenanceType: validated.log.maintenanceType,
    technician: validated.log.technician,
    location: validated.log.location,
    durationHours: validated.log.durationHours,
    description: validated.log.description,
    checklist: validated.log.checklist,
    sensorIds: validated.log.sensorIds,
    technicianNotes: validated.log.technicianNotes,
    createdAt: new Date().toISOString(),
    photoBefore: '',
    photoAfter: '',
    attachment: ''
  }, validated.log)

  const photos = filesByField.photos || []
  const documents = filesByField.documents || []
  const attachments = await createMaintenanceAttachments(event, item.assetId, item.id, photos, documents)
  const linkAttachments = createAttachmentLinkRecords({
    assetId: item.assetId,
    scope: 'MAINTENANCE',
    relatedId: item.id,
    kind: 'DOCUMENT',
    links: payload.documentLinks || []
  })
  const createdAttachments = [...attachments.createdPhotos, ...attachments.createdDocuments, ...linkAttachments]
  try {
    syncSensorReplacements(data, null, item)
    syncSparePartUsage(data, null, item, user.username)
    data.maintenance.push(item)
    appendMaintenanceAttachments(data, createdAttachments)
    await writeData(data)
  } catch (error) {
    await deleteAttachmentRecords(event, createdAttachments)
    throw error
  }
  const drive = await sendDocumentsToDrive(attachments.createdDocuments.map(doc => doc.id))
  return { ...item, drive }
})
