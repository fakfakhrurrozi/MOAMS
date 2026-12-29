import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { normalisasiPeran } from '~~/shared/peran'
import { dirname, resolve } from 'node:path'
import { Pool } from 'pg'
import { defaultMeasurementsByCategory, manufacturerByName } from '~~/shared/asset-catalog'
import { seedMaintenanceTemplates } from '~~/shared/maintenance-templates'
import { catalogGroupDefinition, type CatalogGroup } from '~~/shared/system-catalog'
import { canonicalRegency, MOBILE_FLOAT_REGENCY, MOBILE_PROVINCE, UNIDENTIFIED_REGENCY, wilayahIndonesia } from '~~/shared/wilayah-indonesia'
import { attachmentFileUrl, inferAttachmentBucket, inferAttachmentKind, inferAttachmentScope } from './attachments'
import { mergeCatalogs, seedCatalogs } from './catalogs'
import { hashPassword } from './passwords'
import { normalizeSensors, sensorQuantities } from './sensors'
import type { Asset, AssetDocument, CalibrationLog, CatalogItem, MaintenanceLog, MoamsData } from './types'

const dataPath = resolve(process.cwd(), 'server/data/moams-data.json')
let pool: Pool | undefined
let schemaReady: Promise<void> | undefined
let cachedPostgresData: MoamsData | undefined
let cacheExpiresAt = 0
let postgresReadInFlight: Promise<MoamsData> | undefined
const postgresCacheTtlMs = 15_000

export function databaseUrl() {
  return process.env.DATABASE_URL || process.env.NUXT_DATABASE_URL || ''
}

export function databasePool() {
  if (!pool) {
    pool = new Pool({
      connectionString: databaseUrl(),
      max: 10,
      idleTimeoutMillis: 30000,
      application_name: 'moams'
    })
  }
  return pool
}

function ensureDatabaseSchema() {
  if (!schemaReady) {
    schemaReady = databasePool().query(`
      CREATE TABLE IF NOT EXISTS moams_state (
        id SMALLINT PRIMARY KEY CHECK (id = 1),
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `).then(() => undefined).catch((error) => {
      // Jangan simpan kegagalan: bila PostgreSQL belum siap (mis. restart bersamaan saat
      // pembaruan sistem), permintaan berikutnya harus mencoba lagi.
      schemaReady = undefined
      throw error
    })
  }
  return schemaReady
}

async function writePostgresData(data: MoamsData) {
  await ensureDatabaseSchema()
  await databasePool().query(`
    INSERT INTO moams_state (id, data, updated_at)
    VALUES (1, $1::jsonb, NOW())
    ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()
  `, [JSON.stringify(data)])
  cachedPostgresData = data
  cacheExpiresAt = Date.now() + postgresCacheTtlMs
}

async function readPostgresData() {
  if (cachedPostgresData && Date.now() < cacheExpiresAt) return cachedPostgresData
  if (postgresReadInFlight) return postgresReadInFlight

  postgresReadInFlight = (async () => {
    await ensureDatabaseSchema()
    const result = await databasePool().query<{ data: MoamsData }>('SELECT data FROM moams_state WHERE id = 1')
    if (result.rows[0]?.data) {
      const data = normalizeData(result.rows[0].data)
      cachedPostgresData = data
      cacheExpiresAt = Date.now() + postgresCacheTtlMs
      return data
    }

    let initial: MoamsData
    try {
      initial = normalizeData(JSON.parse(await readFile(dataPath, 'utf-8')) as MoamsData)
    } catch {
      initial = normalizeData(seedData())
    }
    await writePostgresData(initial)
    return initial
  })().finally(() => {
    postgresReadInFlight = undefined
  })

  return postgresReadInFlight
}

function daysFromNow(days: number) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return date.toISOString().slice(0, 10)
}

function yearsAgo(years: number) {
  const date = new Date()
  date.setFullYear(date.getFullYear() - years)
  return date.toISOString().slice(0, 10)
}

function seedData(): MoamsData {
  const assets: Asset[] = [
    {
      id: 'ast-0001',
      code: 'AST-0001',
      name: 'MAWS Tanjung Priok',
      assetType: 'Automatic Weather Station',
      category: 'MAWS',
      vendor: 'Vaisala',
      model: 'AWS310',
      serialNumber: 'MAWS-TP-123456',
      procurementYear: 2021,
      installationDate: yearsAgo(4),
      status: 'ACTIVE',
      province: 'DKI Jakarta',
      regency: 'Jakarta Utara',
      latitude: -6.1048,
      longitude: 106.8806,
      notes: 'Aset utama pelabuhan Tanjung Priok.'
    },
    {
      id: 'ast-0002',
      code: 'AWSM-001',
      name: 'AWS Maritim Bungus',
      assetType: 'AWS Maritim',
      category: 'MAWS',
      vendor: 'Lufft',
      model: 'WS600',
      serialNumber: 'AWS-BGS-0204',
      procurementYear: 2020,
      installationDate: yearsAgo(5),
      status: 'MAINTENANCE',
      province: 'Sumatera Barat',
      regency: 'Padang',
      latitude: -1.0246,
      longitude: 100.3972,
      notes: 'Dalam monitoring pasca preventive maintenance.'
    },
    {
      id: 'ast-0003',
      code: 'AST-0003',
      name: 'HF Radar Selat Sunda',
      assetType: 'High Frequency Radar',
      category: 'HF_RADAR',
      vendor: 'CODAR',
      model: 'SeaSonde',
      serialNumber: 'HFR-SS-0712',
      procurementYear: 2019,
      installationDate: yearsAgo(6),
      status: 'ACTIVE',
      province: 'Banten',
      regency: 'Pandeglang',
      latitude: -6.5631,
      longitude: 105.6904
    },
    {
      id: 'ast-0004',
      code: 'AST-0004',
      name: 'Tide Gauge Bitung',
      assetType: 'Stasiun Pasut',
      category: 'TIDE_GAUGE',
      vendor: 'OTT HydroMet',
      model: 'Radar Level Sensor',
      serialNumber: 'TG-BTG-4051',
      procurementYear: 2022,
      installationDate: yearsAgo(3),
      status: 'ACTIVE',
      province: 'Sulawesi Utara',
      regency: 'Bitung',
      latitude: 1.4434,
      longitude: 125.1897
    },
    {
      id: 'ast-0005',
      code: 'AST-0005',
      name: 'Wave Buoy Selatan Bali',
      assetType: 'Wave Buoy',
      category: 'WAVE_BUOY',
      vendor: 'Datawell',
      model: 'Waverider',
      serialNumber: 'WB-BALI-7781',
      procurementYear: 2023,
      installationDate: yearsAgo(2),
      status: 'ACTIVE',
      province: 'Bali',
      regency: 'Badung',
      latitude: -8.915,
      longitude: 115.05
    },
    {
      id: 'ast-0006',
      code: 'AST-0006',
      name: 'Radar Maritim Kendari',
      assetType: 'Radar Maritim',
      category: 'RADAR_MARITIM',
      vendor: 'Furuno',
      model: 'FAR-2xx8',
      serialNumber: 'RM-KDI-9300',
      procurementYear: 2021,
      installationDate: yearsAgo(4),
      status: 'ACTIVE',
      province: 'Sulawesi Tenggara',
      regency: 'Kendari',
      latitude: -3.9722,
      longitude: 122.5936
    }
  ]

  const maintenance: MaintenanceLog[] = assets.map((asset, index) => ({
    id: `mnt-${asset.code.toLowerCase()}`,
    assetId: asset.id,
    maintenanceDate: daysFromNow(-21 - index * 4),
    maintenanceType: index === 1 ? 'CORRECTIVE' : 'PREVENTIVE',
    technician: index === 1 ? 'Ahmad Pratama' : 'Tim Teknis Maritim',
    location: asset.regency,
    durationHours: index === 1 ? 5 : 4,
    description: 'Pemeriksaan sensor, koneksi, catu daya, enclosure, dan komunikasi data.',
    checklist: ['Pemeriksaan sensor', 'Pembersihan panel surya', 'Pemeriksaan kabel dan konektor', 'Pemeriksaan baterai'],
    technicianNotes: 'Kondisi umum baik. Ditemukan korosi ringan pada konektor dan sudah dibersihkan.'
  }))

  const calibration: CalibrationLog[] = assets.map((asset, index) => ({
    id: `cal-${asset.code.toLowerCase()}`,
    assetId: asset.id,
    calibrationDate: daysFromNow(-210 - index * 3),
    vendor: asset.vendor || 'Vendor Kalibrasi',
    certificateNumber: `CAL-${asset.code}`,
    expiryDate: daysFromNow(index === 1 || index === 5 ? 14 : 45),
    result: 'PASS',
    certificateFile: '#',
    notes: 'Data contoh kalibrasi MOAMS.'
  }))

  return {
    assets,
    maintenance,
    maintenanceTemplates: seedMaintenanceTemplates(),
    calibration,
    documents: [
      {
        id: 'doc-001',
        assetId: 'ast-0001',
        category: 'MANUAL_BOOK',
        title: 'Manual MAWS Tanjung Priok',
        fileUrl: '#',
        description: 'Manual teknis perangkat MAWS.',
        createdAt: daysFromNow(-30)
      },
      {
        id: 'doc-002',
        assetId: 'ast-0003',
        category: 'CALIBRATION_CERTIFICATE',
        title: 'Sertifikat HF Radar Selat Sunda',
        fileUrl: '#',
        description: 'Sertifikat kalibrasi tahunan.',
        createdAt: daysFromNow(-12)
      }
    ],
        users: process.env.NUXT_INITIAL_ADMIN_USERNAME && process.env.NUXT_INITIAL_ADMIN_PASSWORD
      ? [
          {
            username: process.env.NUXT_INITIAL_ADMIN_USERNAME,
            passwordHash: hashPassword(process.env.NUXT_INITIAL_ADMIN_PASSWORD),
            name: 'Superadmin MOAMS',
            role: 'SUPERADMIN',
            active: true,
            createdAt: '2026-01-01T00:00:00.000Z'
          }
        ]
      : [],
    operationalStatusLogs: [],
    catalogs: mergeCatalogs()
  }
}

/**
 * Field tampilan dari presentAsset (label, ringkasan, laporan metadata) yang
 * terbawa kembali dari formulir edit. Tidak disimpan.
 */
const PRESENTED_ASSET_FIELDS = [
  'sensorsDetailed', 'measuredQuantitiesDetailed', 'communicationMethodsDetailed', 'latestCalibration',
  'latestMaintenance', 'maintenanceCount', 'calibrationCount', 'documentCount', 'wmoMetadata', 'wigosMetadata',
  'sensorReplacementLog'
]

export function stripPresentedAssetFields<T extends Record<string, any>>(asset: T): T {
  for (const key of Object.keys(asset)) {
    if (PRESENTED_ASSET_FIELDS.includes(key) || /Label$/.test(key)) delete asset[key]
  }
  return asset
}

function normalizeAsset(stored: Asset): Asset {
  const asset = stripPresentedAssetFields({ ...stored })
  const manufacturer = manufacturerByName(asset.vendor)
  // Samakan nama kabupaten/kota dengan penamaan baku ("Kota X"/"Kabupaten X").
  // Nilai yang tidak dikenali sengaja dibiarkan apa adanya supaya data lapangan
  // tidak dipaksakan menjadi wilayah yang belum tentu benar.
  const canonicalRegencyName = canonicalRegency(asset.province, asset.regency) || asset.regency
  const today = new Date().toISOString()
  const migratedCategory = asset.category === 'HF_RADAR'
    ? (/\bARRAY\b/i.test(asset.name) ? 'HF_RADAR_ARRAY' : 'HF_RADAR_MONOPOLES')
    : asset.category
  // Sensor/besaran jarak pandang dibuang: aloptama tidak pernah memilikinya,
  // entri ini muncul dari salah kaprah kepanjangan VAWS ("Visual").
  const storedQuantities = (asset.measuredQuantities || []).filter(value => value !== 'VISIBILITY')
  const storedSensors = (asset.sensors || []).filter(sensor => sensor.measuredQuantity !== 'VISIBILITY')
  const legacyQuantities = storedQuantities.length ? storedQuantities : defaultMeasurementsByCategory[migratedCategory] || []
  const sensors = normalizeSensors(storedSensors, legacyQuantities, asset.id)
  const migratedAssetType = asset.category === 'HF_RADAR'
    ? (migratedCategory === 'HF_RADAR_ARRAY' ? 'HF Radar Array' : 'HF Radar Monopoles')
    : asset.assetType
  return {
    ...asset,
    category: migratedCategory,
    assetType: migratedAssetType,
    regency: canonicalRegencyName,
    contacts: Array.isArray(asset.contacts) ? asset.contacts : [],
    applicationAreas: Array.isArray(asset.applicationAreas) ? asset.applicationAreas : [],
    description: asset.description || asset.notes || '',
    manufacturerCountry: asset.manufacturerCountry || manufacturer?.country || '',
    manufacturerWebsite: asset.manufacturerWebsite || manufacturer?.website || '',
    ownershipUnit: asset.ownershipUnit || 'PUSMETMAR',
    networkOperatingAuthority: asset.networkOperatingAuthority || asset.custodianName || 'Badan Meteorologi, Klimatologi, dan Geofisika',
    networkType: asset.networkType || 'MARINE_METEOROLOGICAL',
    networkPurpose: asset.networkPurpose || 'Observasi meteorologi maritim dan pemantauan kondisi lingkungan laut.',
    condition: asset.condition || (asset.status === 'ACTIVE' ? 'GOOD' : 'NEEDS_ATTENTION'),
    criticality: asset.criticality || 'IMPORTANT',
    operatingEnvironment: asset.operatingEnvironment || (['WAVE_BUOY', 'MET_BUOY'].includes(asset.category) ? 'OFFSHORE' : 'COASTAL'),
    siteName: asset.siteName || asset.name,
    elevationMeters: asset.elevationMeters ?? 0,
    stationAdministrativeInfo: asset.stationAdministrativeInfo || '',
    surroundingsDescription: asset.surroundingsDescription || '',
    obstaclesDescription: asset.obstaclesDescription || '',
    instrumentLayout: asset.instrumentLayout || '',
    cablingDescription: asset.cablingDescription || '',
    climatologicalDescription: asset.climatologicalDescription || '',
    sensors,
    measuredQuantities: sensorQuantities(sensors),
    samplingIntervalSeconds: asset.samplingIntervalSeconds || 60,
    transmissionIntervalMinutes: asset.transmissionIntervalMinutes || 10,
    powerSource: asset.powerSource || (['WAVE_BUOY', 'MET_BUOY'].includes(asset.category) ? 'SOLAR_BATTERY' : 'GRID_SOLAR'),
    communicationMethods: asset.communicationMethods?.length ? [...new Set(asset.communicationMethods)] : ['GSM'],
    telemetryProvider: asset.telemetryProvider || 'BMKG_NETWORK',
    ipRating: asset.ipRating || 'IP66',
    calibrationIntervalMonths: asset.calibrationIntervalMonths || 12,
    technicalContactName: asset.technicalContactName || 'Tim Teknis Maritim',
    custodianName: asset.custodianName || 'Pusat Meteorologi Maritim',
    createdAt: asset.createdAt || (asset.installationDate ? `${asset.installationDate}T00:00:00.000Z` : today),
    updatedAt: asset.updatedAt || today
  }
}

function normalizeDocument(document: AssetDocument): AssetDocument {
  const scope = inferAttachmentScope(document)
  const kind = inferAttachmentKind(document)
  return {
    ...document,
    scope,
    kind,
    category: scope === 'GENERAL' ? document.category || 'OTHER' : document.category || '',
    storageBucket: inferAttachmentBucket(document),
    fileUrl: document.storedFileName ? attachmentFileUrl(document.id) : document.fileUrl || '#',
    createdAt: document.createdAt || new Date().toISOString().slice(0, 10),
    updatedAt: document.updatedAt || document.createdAt || new Date().toISOString()
  }
}

/**
 * Kunci pembanding master data: mengabaikan beda tanda baca, spasi, dan
 * huruf besar-kecil. "D.I. Yogyakarta" dan "DI Yogyakarta" menghasilkan
 * kunci yang sama sehingga dikenali sebagai satu nilai.
 */
export function catalogComparisonKey(value?: string) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

// Field aset yang nilainya berasal dari master data, beserta kelompoknya.
const assetCatalogFields: Array<[keyof Asset, CatalogGroup]> = [
  ['category', 'ASSET_CATEGORY'], ['assetType', 'ASSET_TYPE'], ['status', 'ASSET_STATUS'],
  ['condition', 'ASSET_CONDITION'], ['criticality', 'ASSET_CRITICALITY'], ['ownershipUnit', 'OWNERSHIP_UNIT'],
  ['vendor', 'MANUFACTURER'], ['model', 'MODEL'], ['province', 'PROVINCE'], ['regency', 'REGENCY'],
  ['operatingEnvironment', 'OPERATING_ENVIRONMENT'], ['networkType', 'NETWORK_TYPE'],
  ['powerSource', 'POWER_SOURCE'], ['telemetryProvider', 'TELEMETRY_PROVIDER'], ['ipRating', 'IP_RATING']
]

/**
 * Menggabungkan entri master data yang sebenarnya sama tetapi berbeda ejaan.
 *
 * Duplikat semacam ini memecah hasil filter: aset Yogyakarta tersebar pada
 * "D.I. Yogyakarta" dan "DI Yogyakarta", sehingga memilih salah satunya hanya
 * memunculkan sebagian aset. Entri bawaan sistem dipertahankan sebagai nilai
 * baku, sedangkan duplikatnya dihapus dan seluruh rujukannya dialihkan.
 *
 * Dijalankan berulang sampai stabil karena menggabungkan induk (Provinsi)
 * dapat memunculkan duplikat baru pada turunannya (Kabupaten/Kota).
 */
function dedupeCatalogs(catalogs: CatalogItem[]) {
  const seedKeys = new Map<string, string>()
  for (const seed of seedCatalogs()) {
    seedKeys.set(`${seed.group}|${seed.parentValue || ''}|${catalogComparisonKey(seed.value)}`, seed.value)
  }

  let current = catalogs
  const renames = new Map<string, string>() // `group|nilaiLama` -> nilaiBaku

  for (let pass = 0; pass < 4; pass++) {
    const buckets = new Map<string, CatalogItem[]>()
    for (const item of current) {
      if (item.deleted) continue
      const key = `${item.group}|${item.parentValue || ''}|${catalogComparisonKey(item.value)}`
      const bucket = buckets.get(key)
      if (bucket) bucket.push(item)
      else buckets.set(key, [item])
    }

    const passRenames = new Map<string, string>()
    const dropIds = new Set<string>()
    for (const [key, items] of buckets) {
      if (items.length < 2) continue
      const seedValue = seedKeys.get(key)
      const canonical = items.find(item => item.value === seedValue)
        || [...items].sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))[0]!
      for (const item of items) {
        if (item.id === canonical.id) continue
        dropIds.add(item.id)
        if (item.value !== canonical.value) passRenames.set(`${item.group}|${item.value}`, canonical.value)
      }
    }
    if (!dropIds.size) break

    for (const [from, to] of passRenames) renames.set(from, to)
    const parentGroupOf = (group: string) => (catalogGroupDefinition(group as CatalogGroup) as any)?.parentGroup
    current = current
      .filter(item => !dropIds.has(item.id))
      .map((item) => {
        const parentGroup = parentGroupOf(item.group)
        const renamed = parentGroup && item.parentValue
          ? passRenames.get(`${parentGroup}|${item.parentValue}`)
          : undefined
        return renamed ? { ...item, parentValue: renamed } : item
      })
  }

  // Rujukan lama tetap perlu dialihkan meski induknya sudah berganti nama.
  const remap = (group: CatalogGroup, value?: string) =>
    (value && renames.get(`${group}|${value}`)) || value

  return { catalogs: current, renames, remap, changed: renames.size > 0 }
}

function applyCatalogRenames(data: MoamsData, assets: Asset[], remap: ReturnType<typeof dedupeCatalogs>['remap']) {
  const nextAssets = assets.map((asset) => {
    const patched: Record<string, any> = { ...asset }
    for (const [field, group] of assetCatalogFields) {
      const value = patched[field as string]
      if (typeof value === 'string' && value) patched[field as string] = remap(group, value)
    }
    patched.communicationMethods = (asset.communicationMethods || []).map(value => remap('COMMUNICATION_METHOD', value)!)
    patched.measuredQuantities = (asset.measuredQuantities || []).map(value => remap('MEASURED_QUANTITY', value)!)
    patched.sensors = (asset.sensors || []).map(sensor => ({
      ...sensor,
      sensorType: remap('SENSOR_TYPE', sensor.sensorType)!,
      measuredQuantity: remap('MEASURED_QUANTITY', sensor.measuredQuantity)!,
      status: remap('SENSOR_STATUS', sensor.status)!,
      manufacturer: remap('MANUFACTURER', sensor.manufacturer),
      model: remap('MODEL', sensor.model),
      dataQualityFlag: remap('DATA_QUALITY_FLAG', sensor.dataQualityFlag)
    }))
    return patched as Asset
  })

  return {
    assets: nextAssets,
    maintenance: (data.maintenance || []).map(item => ({
      ...item,
      maintenanceType: remap('MAINTENANCE_TYPE', item.maintenanceType)!,
      technician: remap('TECHNICIAN_TEAM', item.technician)!
    })),
    calibration: (data.calibration || []).map(item => ({
      ...item,
      calibrationType: remap('CALIBRATION_TYPE', item.calibrationType)!,
      calibrationMethod: remap('CALIBRATION_METHOD', item.calibrationMethod)!,
      vendor: remap('CALIBRATION_VENDOR', item.vendor)!,
      result: remap('CALIBRATION_RESULT', item.result)!,
      calibratedParameters: (item.calibratedParameters || []).map(value => remap('MEASURED_QUANTITY', value)!)
    })),
    documents: (data.documents || []).map(item => ({
      ...item,
      category: remap('DOCUMENT_CATEGORY', item.category)!
    }))
  }
}

function normalizeData(data: MoamsData): MoamsData {
  const assets = data.assets.map(normalizeAsset)
  // Kabupaten/kota yang masih dirujuk aset tidak boleh dibuang meskipun
  // penamaannya belum baku, agar aset tersebut tetap dapat disimpan.
  const regencyInUse = new Set(assets.map(asset => `${asset.province}|${asset.regency}`))
  const isCanonicalRegency = (item: CatalogItem) =>
    item.value === UNIDENTIFIED_REGENCY
    || (item.parentValue === MOBILE_PROVINCE && item.value === MOBILE_FLOAT_REGENCY)
    || (wilayahIndonesia[item.parentValue || '']?.includes(item.value) ?? false)

  const catalogs = mergeCatalogs(data.catalogs || []).map((item) => {
    // Entri kabupaten/kota dengan penamaan lama dipensiunkan supaya dropdown
    // hanya menawarkan nama baku dan hasil filter tidak lagi terpecah.
    if (item.group === 'REGENCY' && !isCanonicalRegency(item)
      && !regencyInUse.has(`${item.parentValue}|${item.value}`)) {
      return { ...item, deleted: true }
    }
    if ((item.group === 'ASSET_CATEGORY' && item.value === 'HF_RADAR') ||
        (item.group === 'ASSET_TYPE' && item.parentValue === 'HF_RADAR')) {
      return { ...item, deleted: true }
    }
    // Koreksi kepanjangan VAWS: Vessel Automatic Weather Station (bukan Visual).
    if (item.value === 'VAWS' && /Visual Automatic Weather Station/i.test(item.label)) {
      return { ...item, label: 'Vessel Automatic Weather Station' }
    }
    // Sensor jarak pandang tidak pernah ada pada aloptama; entri ini lahir dari
    // salah kaprah kepanjangan VAWS ("Visual") sehingga dinonaktifkan.
    if ((item.group === 'MEASURED_QUANTITY' && item.value === 'VISIBILITY') ||
        (item.group === 'SENSOR_TYPE' && item.value === 'Visibility Sensor')) {
      return { ...item, deleted: true }
    }
    return item
  })

  // Gabungkan entri master data yang hanya berbeda ejaan, lalu alihkan seluruh
  // rujukannya. Tanpa ini, aset yang sebenarnya satu provinsi tersebar pada dua
  // nilai berbeda sehingga hasil filter dashboard tidak pernah lengkap.
  const deduped = dedupeCatalogs(catalogs)
  const renamed = applyCatalogRenames(data, assets, deduped.remap)

  return {
    ...data,
    assets: renamed.assets,
    maintenance: renamed.maintenance,
    maintenanceTemplates: (data.maintenanceTemplates?.length ? data.maintenanceTemplates : seedMaintenanceTemplates()).map((item, index) => ({
      ...item,
      active: item.active !== false,
      sortOrder: Number.isFinite(item.sortOrder) ? item.sortOrder : index + 1,
      createdAt: item.createdAt || '2026-01-01T00:00:00.000Z'
    })),
    documents: renamed.documents.map(normalizeDocument),
    calibration: renamed.calibration.map((item) => ({
      ...item,
      calibrationType: item.calibrationType || 'PERIODIC',
      calibrationMethod: item.calibrationMethod || 'LAB_STANDARD',
      calibratedParameters: item.calibratedParameters?.length
        ? [...new Set(item.calibratedParameters)]
        : renamed.assets.find((asset) => asset.id === item.assetId)?.measuredQuantities || [],
      sensorIds: item.sensorIds?.length
        ? [...new Set(item.sensorIds)]
        : renamed.assets.find((asset) => asset.id === item.assetId)?.sensors
          ?.filter(sensor => (item.calibratedParameters || []).includes(sensor.measuredQuantity)).map(sensor => sensor.id) || []
    })),
    users: data.users.map((user) => ({
      username: user.username,
      name: user.name,
      role: normalisasiPeran(user.role),
      active: user.active !== false,
      createdAt: user.createdAt || '2026-01-01T00:00:00.000Z',
      passwordHash: user.passwordHash || (user.password ? hashPassword(user.password) : undefined)
    })),
    operationalStatusLogs: (data.operationalStatusLogs || []).map(log => ({
      ...log,
      statuses: [...new Set(log.statuses?.length ? log.statuses : [log.status])]
    })),
    catalogs: deduped.catalogs,
    spareParts: data.spareParts || [],
    sparePartLogs: data.sparePartLogs || [],
    portableUsage: data.portableUsage || []
  }
}

const sleep = (ms: number) => new Promise(resolveSleep => setTimeout(resolveSleep, ms))

// Kunci baca/tulis berkas di dalam proses: penulisan menunggu pembacaan yang
// sedang berjalan selesai, pembacaan baru menunggu penulisan selesai. Windows
// menolak rename selama berkas tujuan masih dibuka pembaca.
let activeFileReads = 0
let fileWriting: Promise<unknown> | null = null

async function readDataFileRaw() {
  while (fileWriting) await fileWriting.catch(() => undefined)
  activeFileReads += 1
  try {
    return await readFile(dataPath, 'utf-8')
  } finally {
    activeFileReads -= 1
  }
}

/**
 * Mode berkas (tanpa DATABASE_URL). Data contoh hanya dibuat bila berkas data
 * BELUM ADA. Berkas yang ada tetapi gagal dibaca tidak pernah ditimpa: dulu
 * pembacaan yang bertepatan dengan penulisan (berkas sedang terpotong) dianggap
 * rusak lalu seluruh data diganti 6 aset contoh. Sekarang dibaca ulang beberapa
 * kali, dan bila tetap gagal, galatnya dilempar tanpa mengubah berkas.
 */
export async function readData(): Promise<MoamsData> {
  if (databaseUrl()) return readPostgresData()
  let lastError: unknown
  for (let attempt = 0; attempt < 6; attempt += 1) {
    let raw: string
    try {
      raw = await readDataFileRaw()
    } catch (error: any) {
      if (error?.code !== 'ENOENT') throw error
      const data = normalizeData(seedData())
      await writeData(data)
      return data
    }
    try {
      return normalizeData(JSON.parse(raw) as MoamsData)
    } catch (error) {
      lastError = error
      await sleep(50 * (attempt + 1))
    }
  }
  throw createError({ statusCode: 500, statusMessage: `Berkas data MOAMS tidak dapat dibaca: ${(lastError as Error)?.message || lastError}` })
}

// Penulisan berkas diantrikan dan atomik (tulis ke berkas sementara lalu
// rename), sehingga pembaca tidak pernah melihat berkas setengah tertulis.
let fileWriteQueue: Promise<unknown> = Promise.resolve()

async function writeDataFile(data: MoamsData) {
  await mkdir(dirname(dataPath), { recursive: true })
  const temp = `${dataPath}.${process.pid}.${Date.now()}.tmp`
  await writeFile(temp, JSON.stringify(data, null, 2), 'utf-8')
  for (let attempt = 0; ; attempt += 1) {
    try {
      await rename(temp, dataPath)
      return
    } catch (error: any) {
      // Windows menolak rename bila berkas tujuan sedang dibuka pembaca.
      if (attempt >= 20 || !['EPERM', 'EBUSY', 'EACCES'].includes(error?.code)) {
        await unlink(temp).catch(() => undefined)
        throw error
      }
      await sleep(25 * (attempt + 1))
    }
  }
}

async function lockedWriteDataFile(data: MoamsData) {
  let release!: () => void
  fileWriting = new Promise<void>(resolveLock => { release = resolveLock })
  try {
    while (activeFileReads > 0) await sleep(5)
    await writeDataFile(data)
  } finally {
    fileWriting = null
    release()
  }
}

export async function writeData(data: MoamsData) {
  if (databaseUrl()) return writePostgresData(data)
  const next = fileWriteQueue.then(() => lockedWriteDataFile(data), () => lockedWriteDataFile(data))
  fileWriteQueue = next.catch(() => undefined)
  return next
}

/**
 * Menyimpan salinan utuh data sebelum perubahan massal (migrasi), agar dapat
 * dipulihkan tanpa bergantung pada pg_dump. PostgreSQL: tabel
 * moams_state_backups. Berkas: server/data/backups/.
 */
export async function saveStateBackup(data: MoamsData, label: string) {
  if (databaseUrl()) {
    await ensureDatabaseSchema()
    await databasePool().query(`
      CREATE TABLE IF NOT EXISTS moams_state_backups (
        id BIGSERIAL PRIMARY KEY,
        label TEXT NOT NULL,
        data JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `)
    await databasePool().query('INSERT INTO moams_state_backups (label, data) VALUES ($1, $2::jsonb)', [label, JSON.stringify(data)])
    return `moams_state_backups (${label})`
  }
  const folder = resolve(dirname(dataPath), 'backups')
  await mkdir(folder, { recursive: true })
  const file = resolve(folder, `moams-data-${label}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
  await writeFile(file, JSON.stringify(data), 'utf-8')
  return file
}

export async function resetData() {
  const data = normalizeData(seedData())
  await writeData(data)
  return data
}

export function calibrationStatus(calibration: CalibrationLog) {
  const today = new Date()
  const expiry = new Date(`${calibration.expiryDate}T00:00:00`)
  const daysLeft = Math.ceil((expiry.getTime() - today.getTime()) / 86400000)
  if (daysLeft < 0) return { status: 'expired', label: 'Kadaluarsa', daysLeft }
  if (daysLeft <= 30) return { status: 'warning', label: 'Kurang dari 30 hari', daysLeft }
  return { status: 'valid', label: 'Masih Berlaku', daysLeft }
}

export function groupCount<T extends Record<string, any>>(items: T[], key: keyof T) {
  return Object.values(
    items.reduce<Record<string, { key: string; total: number }>>((acc, item) => {
      const value = String(item[key] || '-')
      acc[value] ||= { key: value, total: 0 }
      acc[value].total += 1
      return acc
    }, {})
  ).sort((a, b) => b.total - a.total)
}
