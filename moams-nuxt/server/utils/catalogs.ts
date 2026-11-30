import {
  assetTypesByCategory, categoryOptions, communicationOptions, conditionOptions,
  criticalityOptions, environmentOptions, ipRatingOptions, manufacturers,
  measuredQuantityOptions, ownershipUnitOptions, powerSourceOptions,
  provinceRegencies, statusOptions, telemetryProviderOptions
} from '~~/shared/asset-catalog'
import type { CatalogGroup } from '~~/shared/system-catalog'
import { MOBILE_FLOAT_REGENCY, MOBILE_PROVINCE } from '~~/shared/wilayah-indonesia'
import type { CatalogItem } from './types'

type Seed = Omit<CatalogItem, 'id' | 'active' | 'createdAt'> & { seedId?: string }

export const DOCUMENT_CATEGORY_SEEDS = [
  { value: 'BAST', label: 'BAST dan Berita Acara' },
  { value: 'MAINTENANCE', label: 'Maintenance' },
  { value: 'PKS', label: 'Dokumen PKS' },
  { value: 'MANUAL_BOOK', label: 'Manual Book, SOP, dan Wiring Diagram' },
  { value: 'CALIBRATION_CERTIFICATE', label: 'Kalibrasi' },
  { value: 'INSTALLATION_PHOTO', label: 'Foto Instalasi' },
  { value: 'OTHER', label: 'Lainnya' }
]

/** Pilihan "Lainnya" selalu di urutan paling bawah, sisanya urut abjad. */
const pilihanLainnya = (item: { value: string; label: string }) => item.value === 'OTHER' || /lainnya$/i.test(item.label.trim())
const optionSeeds = (group: CatalogGroup, options: Array<{ value: string; label: string }>): Seed[] =>
  options.map(({ value, label }) => ({ group, value, label }))

const manualSeeds: Seed[] = [
  ...optionSeeds('SENSOR_TYPE', ['Thermometer', 'Hygrometer', 'Barometer', 'Anemometer', 'Wind Vane', 'Rain Gauge', 'Water Level Sensor', 'Wave Sensor', 'Current Sensor', 'Radar Sensor', 'GPS', 'Sensor Lainnya'].map(value => ({ value, label: value }))),
  ...optionSeeds('SENSOR_STATUS', [
    { value: 'OPERATIONAL', label: 'Operasional' }, { value: 'MAINTENANCE', label: 'Dalam Maintenance' },
    { value: 'FAULTY', label: 'Bermasalah' }, { value: 'INACTIVE', label: 'Tidak Aktif' }
  ]),
  ...optionSeeds('NETWORK_TYPE', [
    { value: 'MARINE_METEOROLOGICAL', label: 'Jaringan Meteorologi Maritim' },
    { value: 'OCEANOGRAPHIC', label: 'Jaringan Oseanografi' },
    { value: 'COASTAL', label: 'Jaringan Observasi Pesisir' },
    { value: 'VESSEL', label: 'Jaringan Observasi Kapal' },
    { value: 'REMOTE_SENSING', label: 'Jaringan Penginderaan Jauh' },
    { value: 'OTHER', label: 'Jaringan Lainnya' }
  ]),
  ...optionSeeds('DATA_QUALITY_FLAG', [
    { value: 'GOOD', label: 'Baik' }, { value: 'SUSPECT', label: 'Diragukan' },
    { value: 'BAD', label: 'Buruk' }, { value: 'MISSING', label: 'Data Hilang' },
    { value: 'NOT_EVALUATED', label: 'Belum Dievaluasi' }
  ]),
  ...optionSeeds('MAINTENANCE_TYPE', [
    { value: 'PREVENTIVE', label: 'Preventive' }, { value: 'CORRECTIVE', label: 'Corrective' },
    { value: 'EMERGENCY', label: 'Emergency' }, { value: 'INSPECTION', label: 'Inspeksi Teknis' }
  ]),
  ...optionSeeds('TECHNICIAN_TEAM', ['Tim Teknis Maritim', 'Ahmad Pratama', 'Tim UPT BMKG', 'Vendor Resmi'].map(value => ({ value, label: value }))),
  ...optionSeeds('MAINTENANCE_CHECKLIST', ['Pemeriksaan sensor', 'Pembersihan panel surya', 'Pemeriksaan kabel dan konektor', 'Pemeriksaan baterai', 'Pemeriksaan enclosure', 'Uji komunikasi data', 'Uji catu daya', 'Pemeriksaan korosi'].map(value => ({ value, label: value }))),
  ...optionSeeds('CALIBRATION_TYPE', [
    { value: 'PERIODIC', label: 'Kalibrasi Berkala' }, { value: 'INITIAL', label: 'Kalibrasi Awal' },
    { value: 'POST_REPAIR', label: 'Kalibrasi Pasca Perbaikan' }, { value: 'VERIFICATION', label: 'Verifikasi Antara' }
  ]),
  ...optionSeeds('CALIBRATION_VENDOR', ['Vaisala', 'Lufft', 'CODAR', 'OTT HydroMet', 'Datawell', 'Furuno', 'Laboratorium Kalibrasi BMKG', 'Laboratorium Kalibrasi BRIN'].map(value => ({ value, label: value }))),
  ...optionSeeds('CALIBRATION_METHOD', [
    { value: 'LAB_STANDARD', label: 'Pembandingan dengan Standar Laboratorium' },
    { value: 'REFERENCE_INSTRUMENT', label: 'Pembandingan dengan Instrumen Referensi' },
    { value: 'FIELD_VERIFICATION', label: 'Verifikasi Lapangan' },
    { value: 'FACTORY_CALIBRATION', label: 'Kalibrasi Pabrikan' }
  ]),
  ...optionSeeds('CALIBRATION_RESULT', [
    { value: 'PASS', label: 'Memenuhi' }, { value: 'CONDITIONAL', label: 'Bersyarat' }, { value: 'FAIL', label: 'Tidak Memenuhi' }
  ]),
  // Kategori dokumen (penataan Oktober 2026, lihat migrasi kategori-dokumen):
  // BAST + Berita Acara, Dokumen PKS + Dokumen Lahan, Manual Book + SOP + Wiring Diagram.
  // seedId tetap agar id tidak bergantung pada urutan daftar.
  ...DOCUMENT_CATEGORY_SEEDS.map(({ value, label }) => ({ group: 'DOCUMENT_CATEGORY' as const, value, label, seedId: `catalog-dokumen-${value.toLowerCase()}` }))
]

// Entri untuk metadata peralatan MMS-1 (MAWS dan VAWS). ID-nya ditetapkan
// sendiri, bukan dari urutan, supaya penambahan ini tidak menggeser ID entri
// lama dan tidak bertabrakan dengan entri yang sudah tersimpan di database.
const mms1Seeds: Seed[] = [
  ...['Pyranometer', 'Water Quality Sonde', 'Data Logger', 'Perangkat Komunikasi', 'Perangkat Catu Daya', 'Perangkat Pendukung']
    .map(value => ({ group: 'SENSOR_TYPE' as const, value, label: value, seedId: `catalog-mms1-sensor-type-${slug(value)}` })),
  { group: 'MEASURED_QUANTITY', value: 'SOLAR_RADIATION', label: 'Radiasi Matahari', metadata: { unit: 'W/m2' }, seedId: 'catalog-mms1-quantity-solar-radiation' },
  { group: 'MEASURED_QUANTITY', value: 'WATER_QUALITY', label: 'Kualitas Air (multiparameter)', metadata: { unit: 'multiparameter' }, seedId: 'catalog-mms1-quantity-water-quality' },
  ...[
    { name: 'Kipp & Zonen', country: 'Belanda', website: 'https://www.kippzonen.com', models: ['CM6'] },
    { name: 'Sea-Bird Scientific', country: 'Amerika Serikat', website: 'https://www.seabird.com', models: ['HydroCAT-EP V2'] },
    { name: 'Teltonika', country: 'Lituania', website: 'https://teltonika-networks.com', models: ['RUT240'] }
  ].map(item => ({ group: 'MANUFACTURER' as const, value: item.name, label: item.name, metadata: { country: item.country, website: item.website }, seedId: `catalog-mms1-manufacturer-${slug(item.name)}` })),
  ...([
    ['Kipp & Zonen', 'CM6'], ['Sea-Bird Scientific', 'HydroCAT-EP V2'], ['Teltonika', 'RUT240'],
    ['Lufft', 'Ventus'], ['OTT HydroMet', 'TRH'],
    ['Sutron', 'Baron'], ['Sutron', 'Bubbler'], ['Sutron', 'Iridium Modem'], ['Sutron', '9210 XLite']
  ] as [string, string][]).map(([parentValue, value]) => ({ group: 'MODEL' as const, value, label: value, parentValue, seedId: `catalog-mms1-model-${slug(parentValue)}-${slug(value)}` }))
]

// Suku cadang (November 2026). seedId tetap agar tidak bergantung pada urutan.
const sukuCadangSeeds: Seed[] = [
  { group: 'WAREHOUSE', value: 'GUDANG_PUSAT', label: 'Gudang Pusat', seedId: 'catalog-gudang-pusat' },
  ...([
    ['SENSOR', 'Sensor'], ['DATA_LOGGER', 'Data Logger'], ['KOMUNIKASI', 'Modem dan Komunikasi'],
    ['CATU_DAYA', 'Catu Daya (baterai, panel surya, regulator)'], ['KABEL', 'Kabel dan Konektor'],
    ['MEKANIK', 'Mekanik dan Mounting'], ['LAINNYA', 'Lainnya']
  ] as [string, string][]).map(([value, label]) => ({ group: 'SPARE_PART_CATEGORY' as const, value, label, seedId: `catalog-sc-kategori-${slug(value)}` })),
  ...([
    ['UNIT', 'Unit'], ['PCS', 'Pcs'], ['SET', 'Set'], ['METER', 'Meter'], ['ROLL', 'Roll'], ['BOX', 'Box']
  ] as [string, string][]).map(([value, label]) => ({ group: 'SPARE_PART_UNIT' as const, value, label, seedId: `catalog-sc-satuan-${slug(value)}` }))
]

// Kategori aloptama dari Daftar Aloptama yang belum ada sebelumnya.
const aloptamaSeeds: Seed[] = [
  { group: 'ASSET_CATEGORY', value: 'OCEAN_FLOAT', label: 'Ocean Float', seedId: 'catalog-aloptama-category-ocean-float' },
  { group: 'ASSET_TYPE', value: 'Ocean Float', label: 'Ocean Float (profiling float)', parentValue: 'OCEAN_FLOAT', seedId: 'catalog-aloptama-type-ocean-float' },
  { group: 'MANUFACTURER', value: 'NKE', label: 'NKE', metadata: { country: 'Prancis', website: 'https://www.nke-instrumentation.com' }, seedId: 'catalog-aloptama-manufacturer-nke' },
  { group: 'MODEL', value: 'Belum Teridentifikasi', label: 'Belum Teridentifikasi', parentValue: 'NKE', seedId: 'catalog-aloptama-model-nke-unknown' },
  { group: 'REGENCY', value: MOBILE_FLOAT_REGENCY, label: MOBILE_FLOAT_REGENCY, parentValue: MOBILE_PROVINCE, seedId: 'catalog-aloptama-regency-float' }
]

function slug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function allSeeds(): Seed[] {
  return [
    ...optionSeeds('ASSET_CATEGORY', categoryOptions),
    ...Object.entries(assetTypesByCategory).flatMap(([parentValue, options]) => options.map(item => ({ group: 'ASSET_TYPE' as const, ...item, parentValue }))),
    ...optionSeeds('ASSET_STATUS', statusOptions),
    ...manufacturers.flatMap(manufacturer => [
      { group: 'MANUFACTURER' as const, value: manufacturer.name, label: manufacturer.name, metadata: { country: manufacturer.country, website: manufacturer.website } },
      ...manufacturer.models.map(value => ({ group: 'MODEL' as const, value, label: value, parentValue: manufacturer.name }))
    ]),
    ...optionSeeds('ASSET_CONDITION', conditionOptions),
    ...optionSeeds('ASSET_CRITICALITY', criticalityOptions),
    ...optionSeeds('OWNERSHIP_UNIT', ownershipUnitOptions),
    ...Object.entries(provinceRegencies).flatMap(([province, regencies]) => [
      { group: 'PROVINCE' as const, value: province, label: province },
      ...regencies.map(value => ({ group: 'REGENCY' as const, value, label: value, parentValue: province }))
    ]),
    ...optionSeeds('OPERATING_ENVIRONMENT', environmentOptions),
    ...measuredQuantityOptions.map(item => ({ group: 'MEASURED_QUANTITY' as const, value: item.value, label: item.label, metadata: { unit: item.unit } })),
    ...optionSeeds('POWER_SOURCE', powerSourceOptions),
    ...optionSeeds('COMMUNICATION_METHOD', communicationOptions),
    ...optionSeeds('TELEMETRY_PROVIDER', telemetryProviderOptions),
    ...optionSeeds('IP_RATING', ipRatingOptions),
    ...manualSeeds,
    ...mms1Seeds,
    ...aloptamaSeeds,
    ...sukuCadangSeeds
  ]
}

export function seedCatalogs(): CatalogItem[] {
  return allSeeds().map(({ seedId, ...seed }, index) => ({
    ...seed, id: seedId || `catalog-${String(index + 1).padStart(4, '0')}`, active: true,
    createdAt: '2026-01-01T00:00:00.000Z'
  }))
}

export function mergeCatalogs(items: CatalogItem[] = []) {
  const merged = [...items]
  const ids = new Set(merged.map(item => item.id))
  for (const seed of seedCatalogs()) {
    if (merged.some(item => item.group === seed.group && item.value === seed.value && item.parentValue === seed.parentValue)) continue
    // Id bawaan berbasis urutan bisa bergeser saat daftar bawaan berubah; jangan sampai
    // memakai id milik entri lain.
    const id = ids.has(seed.id) ? `${seed.id}-${seed.group.toLowerCase()}-${seed.value.toLowerCase()}`.replace(/[^a-z0-9-]+/gi, '-') : seed.id
    ids.add(id)
    merged.push({ ...seed, id })
  }
  return merged
}

export function catalogItems(items: CatalogItem[], group: CatalogGroup, includeInactive = false, parentValue?: string) {
  return items.filter(item => !item.deleted && item.group === group && (includeInactive || item.active) && (parentValue === undefined || item.parentValue === parentValue))
    .sort((a, b) => Number(pilihanLainnya(a)) - Number(pilihanLainnya(b)) || a.label.localeCompare(b.label, 'id'))
}

export function catalogItem(items: CatalogItem[], group: CatalogGroup, value?: string, parentValue?: string) {
  return items.find(item => !item.deleted && item.group === group && item.value === value && (parentValue === undefined || item.parentValue === parentValue))
}

export function catalogLabel(items: CatalogItem[], group: CatalogGroup, value?: string, parentValue?: string) {
  return catalogItem(items, group, value, parentValue)?.label || value || '-'
}

export function assertCatalogValue(items: CatalogItem[], group: CatalogGroup, value: string | undefined, field: string, parentValue?: string) {
  if (value && !items.some(item => !item.deleted && item.group === group && item.value === value && item.active && (parentValue === undefined || item.parentValue === parentValue))) {
    throw createError({ statusCode: 400, statusMessage: `${field} tidak tersedia dalam master data` })
  }
}

export function assertCatalogArray(items: CatalogItem[], group: CatalogGroup, values: string[] | undefined, field: string) {
  values?.forEach(value => assertCatalogValue(items, group, value, field))
}
