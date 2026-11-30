import { requireIzin } from '../../utils/auth'
import { createAttachmentLinkRecords, deleteAttachmentRecords } from '../../utils/document-records'
import { kickDriveSync, sendDocumentsToDrive } from '../../utils/drive-sync'
import {
  appendMaintenanceAttachments,
  createMaintenanceAttachments,
  mergeMaintenanceRecord,
  removableMaintenanceAttachments,
  validateMaintenancePayload,
  type MaintenancePayload
} from '../../utils/maintenance-records'
import { readStructuredBody } from '../../utils/request-body'
import { syncSensorReplacements } from '../../utils/sensor-replacements'
import { syncSparePartUsage } from '../../utils/spare-parts'
import { readData, writeData } from '../../utils/store'

export default defineEventHandler(async (event) => {
  const user = await requireIzin(event, 'maintenance.ubah')
  const data = await readData()
  const id = getRouterParam(event, 'id') || ''
  const index = data.maintenance.findIndex(item => item.id === id)
  if (index === -1) throw createError({ statusCode: 404, statusMessage: 'Maintenance tidak ditemukan' })

  const { payload, filesByField } = await readStructuredBody<MaintenancePayload>(event)
  const validated = validateMaintenancePayload(data, payload)
  const existing = data.maintenance[index]!
  const updated = mergeMaintenanceRecord(existing, validated.log)
  const removePhotoIds = [...new Set(payload.removePhotoIds || [])]
  const removeDocumentIds = [...new Set(payload.removeDocumentIds || [])]
  const removable = removableMaintenanceAttachments(data, id, removePhotoIds, removeDocumentIds)
  const attachments = await createMaintenanceAttachments(
    event,
    updated.assetId,
    id,
    filesByField.photos || [],
    filesByField.documents || []
  )

  const linkAttachments = createAttachmentLinkRecords({
    assetId: updated.assetId,
    scope: 'MAINTENANCE',
    relatedId: id!,
    kind: 'DOCUMENT',
    links: payload.documentLinks || []
  })

  const removedIds = new Set([...removable.removablePhotos, ...removable.removableDocuments].map(item => item.id))
  const addedAttachments = [...attachments.createdPhotos, ...attachments.createdDocuments, ...linkAttachments]

  try {
    syncSensorReplacements(data, existing, updated)
    syncSparePartUsage(data, existing, updated, user.username)
    data.maintenance[index] = updated
    data.documents = data.documents
      .filter(item => !removedIds.has(item.id))
      .map(item => item.scope === 'MAINTENANCE' && item.relatedId === id
        ? { ...item, assetId: updated.assetId, updatedAt: new Date().toISOString() }
        : item)
    appendMaintenanceAttachments(data, addedAttachments)
    await writeData(data)
    await deleteAttachmentRecords(event, [...removable.removablePhotos, ...removable.removableDocuments])
  } catch (error) {
    await deleteAttachmentRecords(event, addedAttachments)
    throw error
  }

  const drive = await sendDocumentsToDrive(addedAttachments.map(doc => doc.id))
  if (removable.removableDocuments.length) kickDriveSync()
  return { ...data.maintenance[index], drive }
})
