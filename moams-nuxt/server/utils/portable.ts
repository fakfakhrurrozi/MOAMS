import { attachmentFileUrl, inferAttachmentScope } from './attachments'
import { validDate } from './spare-parts'
import type { Asset, MoamsData, PortableUsage } from './types'

/**
 * Aloptama portable = aset dengan `portable: true`. Ketersediaan dihitung dari
 * status operasional aset dan log penggunaan (data.portableUsage):
 *   NONAKTIF   status aset Tidak Aktif / Decommissioned
 *   DIGUNAKAN  ada penggunaan tanpa tanggal selesai
 *   MAINTENANCE status aset Maintenance
 *   TERSEDIA   selain itu
 */
export type PortableAvailability = 'TERSEDIA' | 'DIGUNAKAN' | 'MAINTENANCE' | 'NONAKTIF'
export const AVAILABILITY_LABELS: Record<PortableAvailability, string> = {
  TERSEDIA: 'Tersedia',
  DIGUNAKAN: 'Sedang digunakan',
  MAINTENANCE: 'Dalam maintenance',
  NONAKTIF: 'Tidak aktif'
}

/** Foto alat portable, foto utama di depan. */
export function portablePhotos(data: MoamsData, asset: Asset) {
  const foto = data.documents
    .filter(doc => doc.assetId === asset.id && inferAttachmentScope(doc) === 'PORTABLE')
    .sort((a, b) => (a.updatedAt || a.createdAt).localeCompare(b.updatedAt || b.createdAt))
    .map(doc => ({ id: doc.id, url: attachmentFileUrl(doc.id), name: doc.originalFileName || doc.title, cover: doc.id === asset.portableCoverPhotoId }))
  const utama = foto.findIndex(item => item.cover)
  if (utama > 0) foto.unshift(...foto.splice(utama, 1))
  if (foto[0]) foto[0].cover = true
  return foto
}

/** Kode otomatis aloptama portable: PRT-001, PRT-002, ... */
export function nextPortableCode(assets: Asset[]) {
  const dipakai = new Set(assets.map(asset => String(asset.code || '').toUpperCase()))
  for (let n = 1; ; n += 1) {
    const kode = `PRT-${String(n).padStart(3, '0')}`
    if (!dipakai.has(kode)) return kode
  }
}

export function currentUsage(data: MoamsData, assetId: string) {
  return (data.portableUsage || []).find(usage => usage.assetId === assetId && !usage.endDate)
}

export function availabilityOf(data: MoamsData, asset: Asset): PortableAvailability {
  if (asset.status === 'INACTIVE' || asset.status === 'DECOMMISSIONED') return 'NONAKTIF'
  if (currentUsage(data, asset.id)) return 'DIGUNAKAN'
  if (asset.status === 'MAINTENANCE') return 'MAINTENANCE'
  return 'TERSEDIA'
}

function calibrationStatus(data: MoamsData, assetId: string) {
  const latest = data.calibration
    .filter(log => log.assetId === assetId)
    .sort((a, b) => b.calibrationDate.localeCompare(a.calibrationDate))[0]
  if (!latest) return { status: 'BELUM', label: 'Belum pernah dikalibrasi', expiryDate: null as string | null, calibrationId: null as string | null }
  const hariIni = new Date().toISOString().slice(0, 10)
  const batas30 = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10)
  const status = latest.expiryDate < hariIni ? 'KEDALUWARSA' : latest.expiryDate <= batas30 ? 'SEGERA' : 'BERLAKU'
  const label = { KEDALUWARSA: 'Kedaluwarsa', SEGERA: 'Habis ≤ 30 hari', BERLAKU: 'Berlaku' }[status]
  return { status, label, expiryDate: latest.expiryDate, calibrationId: latest.id }
}

export function presentPortables(data: MoamsData) {
  const label = (group: string, value?: string) => data.catalogs.find(item => item.group === group && item.value === value)?.label || value || ''
  return data.assets.filter(asset => asset.portable).map((asset) => {
    const availability = availabilityOf(data, asset)
    const usage = currentUsage(data, asset.id)
    const lastMaintenance = data.maintenance
      .filter(log => log.assetId === asset.id)
      .sort((a, b) => b.maintenanceDate.localeCompare(a.maintenanceDate))[0]
    const usages = (data.portableUsage || []).filter(item => item.assetId === asset.id)
    const photos = portablePhotos(data, asset)
    return {
      photos,
      coverUrl: photos[0]?.url || null,
      id: asset.id,
      code: asset.code,
      name: asset.name,
      category: asset.category,
      categoryLabel: label('ASSET_CATEGORY', asset.category),
      assetType: asset.assetType,
      vendor: asset.vendor,
      model: asset.model,
      serialNumber: asset.serialNumber,
      status: asset.status,
      statusLabel: label('ASSET_STATUS', asset.status),
      condition: asset.condition,
      conditionLabel: label('ASSET_CONDITION', asset.condition),
      // Nama tempat yang sama dengan nama alat (isian bawaan server) bukan lokasi basis.
      homeBase: [asset.siteName !== asset.name ? asset.siteName : '', asset.regency, asset.province].filter(v => v && v !== 'Belum Teridentifikasi').join(', '),
      sensorCount: asset.sensors?.length || 0,
      availability,
      availabilityLabel: AVAILABILITY_LABELS[availability],
      currentUsage: usage || null,
      lastMaintenance: lastMaintenance ? { id: lastMaintenance.id, date: lastMaintenance.maintenanceDate, type: lastMaintenance.maintenanceType } : null,
      calibration: calibrationStatus(data, asset.id),
      usageCount: usages.length,
      usageDays: usages.reduce((total, item) => total + durasiHari(item), 0)
    }
  }).sort((a, b) => a.code.localeCompare(b.code, 'id', { numeric: true }))
}

export function durasiHari(usage: PortableUsage) {
  const akhir = usage.endDate || new Date().toISOString().slice(0, 10)
  return Math.max(1, Math.round((Date.parse(akhir) - Date.parse(usage.startDate)) / 86400_000) + 1)
}

export function presentUsage(data: MoamsData, usages: PortableUsage[]) {
  const assets = new Map(data.assets.map(asset => [asset.id, asset]))
  return usages.map(usage => ({
    ...usage,
    assetCode: assets.get(usage.assetId)?.code || '',
    assetName: assets.get(usage.assetId)?.name || 'Aset terhapus',
    active: !usage.endDate,
    days: durasiHari(usage)
  })).sort((a, b) => b.startDate.localeCompare(a.startDate) || b.createdAt.localeCompare(a.createdAt))
}

function text(value: unknown, max = 500) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function koordinat(value: unknown, min: number, max: number, name: string) {
  if (value === undefined || value === null || value === '') return undefined
  const n = Number(value)
  if (!Number.isFinite(n) || n < min || n > max) throw createError({ statusCode: 400, statusMessage: `${name} tidak valid` })
  return n
}

/** Validasi penggunaan; periode tidak boleh bertumpang tindih dengan penggunaan lain aset yang sama. */
export function validateUsage(data: MoamsData, body: Partial<PortableUsage>, selfId?: string) {
  const asset = data.assets.find(item => item.id === body.assetId)
  if (!asset || !asset.portable) throw createError({ statusCode: 400, statusMessage: 'Aloptama portable tidak ditemukan' })
  const startDate = validDate(body.startDate, 'Tanggal mulai')
  const endDate = body.endDate ? validDate(body.endDate, 'Tanggal selesai') : undefined
  const plannedEndDate = body.plannedEndDate ? validDate(body.plannedEndDate, 'Rencana selesai') : undefined
  if (endDate && endDate < startDate) throw createError({ statusCode: 400, statusMessage: 'Tanggal selesai tidak boleh sebelum tanggal mulai' })
  if (plannedEndDate && plannedEndDate < startDate) throw createError({ statusCode: 400, statusMessage: 'Rencana selesai tidak boleh sebelum tanggal mulai' })
  const location = text(body.location)
  const activity = text(body.activity)
  const responsiblePerson = text(body.responsiblePerson, 200)
  if (!location) throw createError({ statusCode: 400, statusMessage: 'Lokasi penggunaan wajib diisi' })
  if (!activity) throw createError({ statusCode: 400, statusMessage: 'Kegiatan/keperluan wajib diisi' })
  if (!responsiblePerson) throw createError({ statusCode: 400, statusMessage: 'Penanggung jawab wajib diisi' })
  if (!selfId && (asset.status === 'INACTIVE' || asset.status === 'DECOMMISSIONED')) {
    throw createError({ statusCode: 400, statusMessage: `${asset.code} berstatus tidak aktif` })
  }
  const akhirIni = endDate || '9999-12-31'
  const bentrok = (data.portableUsage || []).find(other => other.assetId === asset.id && other.id !== selfId
    && other.startDate <= akhirIni && startDate <= (other.endDate || '9999-12-31'))
  if (bentrok) {
    throw createError({
      statusCode: 409,
      statusMessage: bentrok.endDate
        ? `Periode bertumpang tindih dengan penggunaan ${bentrok.startDate} s.d. ${bentrok.endDate} (${bentrok.activity})`
        : `${asset.code} sedang digunakan sejak ${bentrok.startDate} (${bentrok.activity}); catat pengembaliannya dulu`
    })
  }
  return {
    assetId: asset.id,
    startDate,
    plannedEndDate,
    endDate,
    location,
    province: text(body.province, 120) || undefined,
    latitude: koordinat(body.latitude, -90, 90, 'Lintang'),
    longitude: koordinat(body.longitude, -180, 180, 'Bujur'),
    activity,
    responsiblePerson,
    contact: text(body.contact, 200) || undefined,
    notes: text(body.notes, 2000) || undefined,
    returnCondition: endDate ? text(body.returnCondition, 120) || undefined : undefined,
    returnNotes: endDate ? text(body.returnNotes, 2000) || undefined : undefined
  }
}
