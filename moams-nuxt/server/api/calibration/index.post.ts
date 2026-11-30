import { requireIzin } from '../../utils/auth'
import { createCalibrationAttachments, mergeCalibrationRecord, validateCalibrationPayload, type CalibrationPayload } from '../../utils/calibration-records'
import { createAttachmentLinkRecords, deleteAttachmentRecords } from '../../utils/document-records'
import { sendDocumentsToDrive } from '../../utils/drive-sync'
import { readStructuredBody } from '../../utils/request-body'
import { readData, writeData } from '../../utils/store'
import type { CalibrationLog } from '../../utils/types'

export default defineEventHandler(async (event) => {
  await requireIzin(event, 'kalibrasi.ubah')
  const { payload, filesByField } = await readStructuredBody<CalibrationPayload>(event)
  const data = await readData()
  const validated = validateCalibrationPayload(data, payload)
  const item: CalibrationLog = mergeCalibrationRecord({
    id: crypto.randomUUID(),
    assetId: validated.log.assetId,
    calibrationDate: validated.log.calibrationDate,
    vendor: validated.log.vendor,
    certificateNumber: validated.log.certificateNumber,
    expiryDate: validated.log.expiryDate,
    result: validated.log.result,
    calibrationType: validated.log.calibrationType,
    calibrationMethod: validated.log.calibrationMethod,
    calibratedParameters: validated.log.calibratedParameters,
    sensorIds: validated.log.sensorIds,
    certificateFile: '',
    notes: validated.log.notes
  }, validated.log)

  const attachments = [
    ...await createCalibrationAttachments(event, item.assetId, item.id, filesByField.documents || []),
    ...createAttachmentLinkRecords({
      assetId: item.assetId,
      scope: 'CALIBRATION',
      relatedId: item.id,
      kind: 'DOCUMENT',
      links: payload.documentLinks || []
    })
  ]
  try {
    data.calibration.push(item)
    data.documents.push(...attachments)
    await writeData(data)
  } catch (error) {
    await deleteAttachmentRecords(event, attachments)
    throw error
  }
  const drive = await sendDocumentsToDrive(attachments.map(doc => doc.id))
  return { ...item, drive }
})
