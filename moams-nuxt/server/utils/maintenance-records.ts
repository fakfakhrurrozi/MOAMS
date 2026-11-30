import { attachmentBuckets, filterAttachments } from './attachments'
import { assertCatalogValue } from './catalogs'
import { createAttachmentRecords, deleteAttachmentRecords } from './document-records'
import { checklistSensorIds } from '~~/shared/maintenance-templates'
import { validateSensorReplacements, type SensorReplacementInput } from './sensor-replacements'
import { validateSparePartUsage, type SparePartUsageInput } from './spare-parts'
import type { AssetDocument, MaintenanceLog, MoamsData } from './types'

export interface MaintenancePayload {
  assetId?: string
  maintenanceDate?: string
  maintenanceType?: string
  technician?: string
  durationHours?: number | string
  description?: string
  checklist?: string[]
  sensorIds?: string[]
  sensorReplacements?: SensorReplacementInput[]
  sparePartUsage?: SparePartUsageInput[]
  technicianNotes?: string
  removePhotoIds?: string[]
  documentLinks?: string[]
  removeDocumentIds?: string[]
}

export function validateMaintenancePayload(data: MoamsData, body: MaintenancePayload) {
  const asset = data.assets.find((item) => item.id === body.assetId)
  if (!asset) throw createError({ statusCode: 400, statusMessage: 'Aset tidak ditemukan' })
  const maintenanceType = (body.maintenanceType || '').trim()
  const technician = (body.technician || '').trim()
  const description = (body.description || '').trim()
  const checklist = [...new Set((body.checklist || []).filter(Boolean))]
  // Daftar sensor dikirim eksplisit oleh form, termasuk saat pengguna sengaja
  // melepas centang sebuah sensor. Sensor hasil deteksi checklist hanya dipakai
  // sebagai cadangan bila pemanggil tidak mengirim sensorIds sama sekali.
  const sensorReplacements = validateSensorReplacements(asset, body.sensorReplacements)
  // Sensor yang diganti otomatis termasuk sensor yang dikerjakan.
  const sensorIds = [...new Set([
    ...(body.sensorIds ? body.sensorIds.filter(Boolean) : checklistSensorIds(checklist)),
    ...sensorReplacements.map(entry => entry.sensorId)
  ])]
  const durationHours = Number(body.durationHours || 0)
  const sparePartUsage = validateSparePartUsage(data, body.sparePartUsage, sensorReplacements)

  assertCatalogValue(data.catalogs, 'MAINTENANCE_TYPE', maintenanceType, 'Jenis maintenance')
  assertCatalogValue(data.catalogs, 'TECHNICIAN_TEAM', technician, 'Tim/teknisi')
  if (!description) throw createError({ statusCode: 400, statusMessage: 'Deskripsi pekerjaan wajib diisi' })
  if (!checklist.length) throw createError({ statusCode: 400, statusMessage: 'Pilih minimal satu checklist pekerjaan' })
  if (sensorIds.some(id => !asset.sensors?.some(sensor => sensor.id === id))) {
    throw createError({ statusCode: 400, statusMessage: 'Sensor maintenance tidak sesuai dengan aset yang dipilih' })
  }
  if (!Number.isFinite(durationHours) || durationHours < 0) {
    throw createError({ statusCode: 400, statusMessage: 'Durasi maintenance tidak valid' })
  }

  return {
    asset,
    log: {
      assetId: asset.id,
      maintenanceDate: body.maintenanceDate || new Date().toISOString().slice(0, 10),
      maintenanceType,
      technician,
      location: `${asset.siteName || asset.name}, ${asset.regency}`,
      durationHours,
      description,
      checklist,
      sensorIds,
      sensorReplacements,
      sparePartUsage,
      technicianNotes: (body.technicianNotes || '').trim()
    }
  }
}

export async function createMaintenanceAttachments(
  event: Parameters<typeof createAttachmentRecords>[0],
  assetId: string,
  maintenanceId: string,
  photos: Parameters<typeof createAttachmentRecords>[1]['files'],
  documents: Parameters<typeof createAttachmentRecords>[1]['files']
) {
  const createdPhotos = await createAttachmentRecords(event, {
    assetId,
    scope: 'MAINTENANCE',
    relatedId: maintenanceId,
    kind: 'PHOTO',
    bucket: attachmentBuckets.MAINTENANCE_PHOTO,
    files: photos
  })
  try {
    const createdDocuments = await createAttachmentRecords(event, {
      assetId,
      scope: 'MAINTENANCE',
      relatedId: maintenanceId,
      kind: 'DOCUMENT',
      bucket: attachmentBuckets.MAINTENANCE_DOCUMENT,
      files: documents
    })
    return { createdPhotos, createdDocuments }
  } catch (error) {
    await deleteAttachmentRecords(event, createdPhotos)
    throw error
  }
}

export function maintenanceAttachments(data: MoamsData, maintenanceId: string) {
  const photos = filterAttachments(data.documents, 'MAINTENANCE', maintenanceId, 'PHOTO')
  const documents = filterAttachments(data.documents, 'MAINTENANCE', maintenanceId, 'DOCUMENT')
  return { photos, documents }
}

export function removableMaintenanceAttachments(
  data: MoamsData,
  maintenanceId: string,
  photoIds: string[],
  documentIds: string[]
) {
  const { photos, documents } = maintenanceAttachments(data, maintenanceId)
  const removablePhotos = photos.filter(item => photoIds.includes(item.id))
  const removableDocuments = documents.filter(item => documentIds.includes(item.id))
  return { removablePhotos, removableDocuments }
}

export function mergeMaintenanceRecord(base: MaintenanceLog, input: ReturnType<typeof validateMaintenancePayload>['log']): MaintenanceLog {
  return {
    ...base,
    ...input,
    photoBefore: '',
    photoAfter: '',
    attachment: ''
  }
}

export function appendMaintenanceAttachments(data: MoamsData, attachments: AssetDocument[]) {
  data.documents.push(...attachments)
}
