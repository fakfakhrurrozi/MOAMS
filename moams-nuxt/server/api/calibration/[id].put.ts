import { requireIzin } from '../../utils/auth'
import { calibrationAttachments, createCalibrationAttachments, mergeCalibrationRecord, validateCalibrationPayload, type CalibrationPayload } from '../../utils/calibration-records'
import { createAttachmentLinkRecords } from '../../utils/document-records'
import { deleteAttachmentRecords } from '../../utils/document-records'
import { kickDriveSync, sendDocumentsToDrive } from '../../utils/drive-sync'
import { readStructuredBody } from '../../utils/request-body'
import { readData, writeData } from '../../utils/store'

export default defineEventHandler(async (event) => {
  await requireIzin(event, 'kalibrasi.ubah')
  const data = await readData()
  const id = getRouterParam(event, 'id') || ''
  const index = data.calibration.findIndex(item => item.id === id)
  if (index === -1) throw createError({ statusCode: 404, statusMessage: 'Kalibrasi tidak ditemukan' })

  const { payload, filesByField } = await readStructuredBody<CalibrationPayload>(event)
  const validated = validateCalibrationPayload(data, payload)
  const existing = data.calibration[index]!
  const updated = mergeCalibrationRecord(existing, validated.log)
  const removeDocumentIds = new Set(payload.removeDocumentIds || [])
  const removableDocuments = calibrationAttachments(data, id).filter(item => removeDocumentIds.has(item.id))
  const addedAttachments = [
    ...await createCalibrationAttachments(event, updated.assetId, id, filesByField.documents || []),
    ...createAttachmentLinkRecords({ assetId: updated.assetId, scope: 'CALIBRATION', relatedId: id!, kind: 'DOCUMENT', links: payload.documentLinks || [] })
  ]

  try {
    data.calibration[index] = updated
    data.documents = data.documents
      .filter(item => !removeDocumentIds.has(item.id))
      .map(item => item.scope === 'CALIBRATION' && item.relatedId === id
        ? { ...item, assetId: updated.assetId, updatedAt: new Date().toISOString() }
        : item)
    data.documents.push(...addedAttachments)
    await writeData(data)
    await deleteAttachmentRecords(event, removableDocuments)
  } catch (error) {
    await deleteAttachmentRecords(event, addedAttachments)
    throw error
  }

  const drive = await sendDocumentsToDrive(addedAttachments.map(doc => doc.id))
  if (removableDocuments.length) kickDriveSync()
  return { ...data.calibration[index], drive }
})
