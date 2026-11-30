import { assertCatalogArray, assertCatalogValue } from './catalogs'
import {
  APPLICATION_AREAS, CLIMATE_ZONES, DATA_LEVELS, DATA_POLICIES, INTERNATIONAL_EXCHANGE, REFERENCE_TIMES,
  REPRESENTATIVENESS, SAMPLING_STRATEGIES, STATION_TYPES, SURFACE_COVER, SURFACE_ROUGHNESS, WIGOS_ID_PATTERN,
  type CodeOption
} from '~~/shared/wigos-metadata'
import type { Asset, AssetContact, CatalogItem } from './types'

const TEXT_FIELDS = [
  'district', 'village', 'fundingSource', 'programmeAffiliation', 'stationCluster', 'topography', 'eventsAtFacility',
  'instrumentSpecifications', 'observationSchedule', 'processingCentre', 'spatialReportingInterval', 'dataFormat',
  'qualityFlaggingSystem', 'referenceDatum'
] as const
const CODE_FIELDS: Array<[keyof Asset, CodeOption[], string]> = [
  ['representativeness', REPRESENTATIVENESS, 'Keterwakilan'],
  ['stationType', STATION_TYPES, 'Jenis stasiun/platform'],
  ['surfaceCover', SURFACE_COVER, 'Tutupan permukaan'],
  ['surfaceRoughness', SURFACE_ROUGHNESS, 'Kekasaran permukaan'],
  ['climateZone', CLIMATE_ZONES, 'Zona iklim'],
  ['samplingStrategy', SAMPLING_STRATEGIES, 'Strategi sampling'],
  ['dataLevel', DATA_LEVELS, 'Level data'],
  ['referenceTime', REFERENCE_TIMES, 'Acuan waktu'],
  ['internationalExchange', INTERNATIONAL_EXCHANGE, 'Pertukaran internasional'],
  ['dataPolicy', DATA_POLICIES, 'Kebijakan data']
]

/**
 * Merapikan field tambahan (wilayah, sumber dana, kontak, metadata WIGOS) dari
 * isian formulir. Dipakai saat membuat dan mengubah aset.
 */
export function assetExtras(body: Partial<Asset>, previous: Partial<Asset> = {}): Partial<Asset> {
  const extras: Partial<Asset> = {}
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : undefined)
  for (const field of TEXT_FIELDS) {
    const value = field in body ? text(body[field]) : previous[field]
    extras[field] = (value || undefined) as never
  }
  for (const [field] of CODE_FIELDS) {
    const value = field in body ? text(body[field]) : previous[field]
    extras[field] = (value || undefined) as never
  }
  extras.wigosId = ('wigosId' in body ? text(body.wigosId) : previous.wigosId) || undefined
  extras.portable = ('portable' in body ? body.portable === true || (body.portable as unknown) === 'true' : previous.portable === true) || undefined
  extras.applicationAreas = [...new Set((body.applicationAreas ?? previous.applicationAreas ?? []).filter(Boolean))]
  const latency = 'reportingLatencyMinutes' in body ? body.reportingLatencyMinutes : previous.reportingLatencyMinutes
  extras.reportingLatencyMinutes = latency === undefined || latency === null || (latency as unknown) === '' ? undefined : Number(latency)
  extras.contacts = (body.contacts ?? previous.contacts ?? [])
    .map((contact: AssetContact) => ({
      name: text(contact?.name) || '',
      role: text(contact?.role) || '',
      phone: text(contact?.phone) || '',
      email: text(contact?.email) || '',
      organization: text(contact?.organization) || ''
    }))
    .filter(contact => contact.name || contact.phone || contact.email)
  return extras
}

/**
 * Kode aset harus unik. MAWS dan VAWS MMS-1 memakai WIGOS-ID sebagai kode,
 * aset lain boleh dikosongkan agar dibuat otomatis (AST-0001, AST-0002, ...).
 */
export function resolveAssetCode(assets: Asset[], requested: string | undefined, selfId?: string) {
  const code = (requested || '').trim()
  const taken = (value: string) => assets.some(asset => asset.id !== selfId && asset.code.toUpperCase() === value.toUpperCase())
  if (code) {
    if (code.length > 60) throw createError({ statusCode: 400, statusMessage: 'Kode aset maksimal 60 karakter' })
    if (taken(code)) throw createError({ statusCode: 400, statusMessage: `Kode aset ${code} sudah dipakai aset lain` })
    return code
  }
  for (let number = assets.length + 1; ; number += 1) {
    const generated = `AST-${String(number).padStart(4, '0')}`
    if (!taken(generated)) return generated
  }
}

export function validateAsset(asset: Partial<Asset>, catalogs: CatalogItem[]) {
  const category = asset.category || 'MAWS'
  assertCatalogValue(catalogs, 'ASSET_CATEGORY', category, 'Kategori')
  assertCatalogValue(catalogs, 'ASSET_STATUS', asset.status, 'Status')
  assertCatalogValue(catalogs, 'NETWORK_TYPE', asset.networkType, 'Jenis jaringan observasi')
  assertCatalogValue(catalogs, 'ASSET_TYPE', asset.assetType, 'Jenis alat', category)
  assertCatalogValue(catalogs, 'MANUFACTURER', asset.vendor, 'Pabrikan')
  assertCatalogValue(catalogs, 'MODEL', asset.model, 'Model', asset.vendor)
  assertCatalogValue(catalogs, 'PROVINCE', asset.province, 'Provinsi')
  assertCatalogValue(catalogs, 'REGENCY', asset.regency, 'Kabupaten/kota', asset.province)
  assertCatalogValue(catalogs, 'OWNERSHIP_UNIT', asset.ownershipUnit, 'Unit pemilik')
  assertCatalogValue(catalogs, 'ASSET_CONDITION', asset.condition, 'Kondisi')
  assertCatalogValue(catalogs, 'ASSET_CRITICALITY', asset.criticality, 'Tingkat kekritisan')
  assertCatalogValue(catalogs, 'OPERATING_ENVIRONMENT', asset.operatingEnvironment, 'Lingkungan operasi')
  assertCatalogValue(catalogs, 'POWER_SOURCE', asset.powerSource, 'Sumber daya')
  assertCatalogValue(catalogs, 'TELEMETRY_PROVIDER', asset.telemetryProvider, 'Provider telemetri')
  assertCatalogValue(catalogs, 'IP_RATING', asset.ipRating, 'IP rating')
  assertCatalogArray(catalogs, 'COMMUNICATION_METHOD', asset.communicationMethods, 'Metode komunikasi')
  assertCatalogArray(catalogs, 'MEASURED_QUANTITY', asset.measuredQuantities, 'Besaran terukur')
  if (asset.wigosId && !WIGOS_ID_PATTERN.test(asset.wigosId)) {
    throw createError({ statusCode: 400, statusMessage: 'Format WIGOS ID tidak sesuai, contoh: 0-22000-0-5301766' })
  }
  for (const [field, options, label] of CODE_FIELDS) {
    const value = asset[field]
    if (value && !options.some(option => option.value === value)) {
      throw createError({ statusCode: 400, statusMessage: `${label} tidak sesuai tabel kode WMO-No. 1192` })
    }
  }
  if ((asset.applicationAreas || []).some(value => !APPLICATION_AREAS.some(option => option.value === value))) {
    throw createError({ statusCode: 400, statusMessage: 'Area aplikasi tidak sesuai tabel kode WMO-No. 1192' })
  }
  if (asset.reportingLatencyMinutes !== undefined && (!Number.isFinite(asset.reportingLatencyMinutes) || asset.reportingLatencyMinutes < 0)) {
    throw createError({ statusCode: 400, statusMessage: 'Ketepatan waktu pelaporan harus berupa angka menit' })
  }
  if ((asset.contacts || []).some(contact => !contact.name)) {
    throw createError({ statusCode: 400, statusMessage: 'Setiap kontak tambahan wajib memiliki nama' })
  }
  if ((asset.issueFollowUp || '').length > 10000) {
    throw createError({ statusCode: 400, statusMessage: 'Tindak lanjut maksimal 10.000 karakter' })
  }

  if (asset.latitude != null && (asset.latitude < -90 || asset.latitude > 90)) {
    throw createError({ statusCode: 400, statusMessage: 'Latitude harus berada antara -90 dan 90' })
  }
  if (asset.longitude != null && (asset.longitude < -180 || asset.longitude > 180)) {
    throw createError({ statusCode: 400, statusMessage: 'Longitude harus berada antara -180 dan 180' })
  }
}
