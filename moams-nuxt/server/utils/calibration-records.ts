import { attachmentBuckets, filterAttachments } from './attachments'
import { assertCatalogValue } from './catalogs'
import { createAttachmentRecords } from './document-records'
import type { CalibrationLog, MoamsData } from './types'

export interface CalibrationPayload {
  assetId?: string
  calibrationDate?: string
  vendor?: string
  certificateNumber?: string
  expiryDate?: string
  result?: string
  calibrationType?: string
  calibrationMethod?: string
  calibratedParameters?: string[]
  sensorIds?: string[]
  calibratedSensorTypes?: string[]
  notes?: string
  documentLinks?: string[]
  removeDocumentIds?: string[]
}

export function validateCalibrationPayload(data: MoamsData, body: CalibrationPayload) {
  const asset = data.assets.find((item) => item.id === body.assetId)
  if (!asset) throw createError({ statusCode: 400, statusMessage: 'Aset tidak ditemukan' })
  const calibrationType = (body.calibrationType || '').trim()
  const calibrationMethod = (body.calibrationMethod || '').trim()
  const vendor = (body.vendor || '').trim()
  const certificateNumber = (body.certificateNumber || '').trim()
  const sensorIds = [...new Set((body.sensorIds || []).filter(Boolean))]
  const calibratedSensorTypes = [...new Set((body.calibratedSensorTypes || []).filter(Boolean))]
  if (!sensorIds.length && !calibratedSensorTypes.length) {
    throw createError({ statusCode: 400, statusMessage: 'Pilih minimal satu sensor aset atau jenis sensor dari master data' })
  }
  const sensors = sensorIds.map(id => asset.sensors?.find(sensor => sensor.id === id))
  if (sensors.some(sensor => !sensor)) throw createError({ statusCode: 400, statusMessage: 'Sensor kalibrasi tidak sesuai dengan aset yang dipilih' })
  calibratedSensorTypes.forEach(value => assertCatalogValue(data.catalogs, 'SENSOR_TYPE', value, 'Jenis sensor'))
  const calibratedParameters = [...new Set((body.calibratedParameters?.length ? body.calibratedParameters : sensors.map(sensor => sensor!.measuredQuantity)).filter(Boolean))]

  assertCatalogValue(data.catalogs, 'CALIBRATION_TYPE', calibrationType, 'Jenis kalibrasi')
  assertCatalogValue(data.catalogs, 'CALIBRATION_METHOD', calibrationMethod, 'Metode kalibrasi')
  assertCatalogValue(data.catalogs, 'CALIBRATION_VENDOR', vendor, 'Vendor/laboratorium')
  assertCatalogValue(data.catalogs, 'CALIBRATION_RESULT', body.result, 'Hasil kalibrasi')
  calibratedParameters.forEach(value => assertCatalogValue(data.catalogs, 'MEASURED_QUANTITY', value, 'Parameter kalibrasi'))
  // Parameter hanya bisa diturunkan dari sensor aset; kalibrasi yang hanya memakai
  // jenis sensor dari master data boleh tanpa parameter terukur.
  if (!calibratedParameters.length && sensorIds.length) {
    throw createError({ statusCode: 400, statusMessage: 'Pilih minimal satu parameter kalibrasi' })
  }
  if (!certificateNumber) throw createError({ statusCode: 400, statusMessage: 'Nomor sertifikat wajib diisi' })

  return {
    asset,
    log: {
      assetId: asset.id,
      calibrationDate: body.calibrationDate || new Date().toISOString().slice(0, 10),
      vendor,
      certificateNumber,
      expiryDate: body.expiryDate || new Date().toISOString().slice(0, 10),
      result: body.result || 'PASS',
      calibrationType,
      calibrationMethod,
      calibratedParameters,
      sensorIds,
      calibratedSensorTypes,
      certificateFile: '',
      notes: (body.notes || '').trim()
    }
  }
}

export async function createCalibrationAttachments(
  event: Parameters<typeof createAttachmentRecords>[0],
  assetId: string,
  calibrationId: string,
  documents: Parameters<typeof createAttachmentRecords>[1]['files']
) {
  return createAttachmentRecords(event, {
    assetId,
    scope: 'CALIBRATION',
    relatedId: calibrationId,
    kind: 'DOCUMENT',
    bucket: attachmentBuckets.CALIBRATION_DOCUMENT,
    files: documents
  })
}

export function calibrationAttachments(data: MoamsData, calibrationId: string) {
  return filterAttachments(data.documents, 'CALIBRATION', calibrationId, 'DOCUMENT')
}

export function mergeCalibrationRecord(base: CalibrationLog, input: ReturnType<typeof validateCalibrationPayload>['log']): CalibrationLog {
  return {
    ...base,
    ...input,
    certificateFile: ''
  }
}
