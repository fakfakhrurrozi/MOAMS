import { dailySyncDue } from '~~/shared/monitoring-schedule'
import { readData, writeData } from './store'
import type { Asset, MonitoringSnapshot, MonitoringStation, MoamsData } from './types'
import { grupMonitoringAset } from '~~/shared/maws-awsm'

interface ExternalStation {
  station_name?: string
  site?: string
  Lokasi?: string
  system?: string
  status?: string
  severity?: number
  availability_percent?: number
  received_data?: number
  expected_data?: number
  missing_data?: number
  available?: number
  expected?: number
  missing?: number
  last_update?: string | null
  latitude?: number | null
  longitude?: number | null
  position_timestamp?: string | null
}

interface ExternalEquipment extends ExternalStation {
  equipment?: string
  name?: string
  sla_percent?: number
  source?: ExternalStation
}

interface ExternalMonitoring {
  report_mode?: string
  generated_at?: string
  window_start_wib?: string
  window_end_wib?: string
  summary?: {
    overall?: {
      average_sla_percent?: number
    }
    by_equipment?: Record<string, {
      average_sla_percent?: number
    }>
  }
  top_issues?: ExternalEquipment[]
  equipment?: ExternalEquipment[]
}

export function normalizedSystem(value?: string) {
  return String(value || 'UNKNOWN').trim().replace(/\s+/g, ' ').toUpperCase()
}

function normalizedStatus(item: ExternalEquipment) {
  const source = item.source || item
  const raw = String(item.status || source.status || '').trim().toUpperCase()
  if (raw === 'OK' || raw === 'NORMAL' || raw === 'ACTIVE') return 'NORMAL'
  if (raw.includes('WARNING')) return 'WARNING'
  if (raw.includes('OFFLINE') || raw === 'INACTIVE') return 'OFFLINE'
  if (raw === 'NOT OK' || raw === 'NOT_OK') {
    return Number(source.received_data || 0) === 0 || !source.last_update ? 'NO DATA' : 'WARNING'
  }
  return 'NO DATA'
}

function validCoordinate(value: unknown, min: number, max: number) {
  if (value === null || value === undefined || value === '') return null
  const coordinate = Number(value)
  return Number.isFinite(coordinate) && coordinate >= min && coordinate <= max ? coordinate : null
}

function station(item: ExternalEquipment): MonitoringStation {
  const source = item.source || item
  return {
    stationName: item.name?.trim() || source.station_name?.trim() || 'Stasiun tanpa nama',
    locationName: source.Lokasi?.trim(),
    system: normalizedSystem(item.equipment || source.system),
    status: normalizedStatus(item),
    rawStatus: String(item.status || source.status || '').trim().toUpperCase(),
    severity: Number(source.severity || 0),
    availabilityPercent: Number(item.sla_percent ?? source.availability_percent ?? 0),
    receivedData: source.received_data ?? source.available,
    expectedData: source.expected_data ?? source.expected,
    missingData: source.missing_data ?? source.missing,
    lastUpdate: source.last_update,
    latitude: validCoordinate(item.latitude ?? source.latitude, -90, 90),
    longitude: validCoordinate(item.longitude ?? source.longitude, -180, 180),
    positionTimestamp: item.position_timestamp || source.position_timestamp || null
  }
}

function reportDate(generatedAt: string, mode: 'daily' | 'near_realtime') {
  const generated = new Date(generatedAt)
  if (!Number.isFinite(generated.getTime())) return generatedAt.slice(0, 10)
  if (mode === 'daily') generated.setDate(generated.getDate() - 1)
  return generated.toISOString().slice(0, 10)
}

function summaryBySystem(stations: MonitoringStation[], externalSummary: ExternalMonitoring['summary']) {
  const systems = [...new Set(stations.map(item => item.system))]
  return Object.fromEntries(systems.map((system) => {
    const items = stations.filter(item => item.system === system)
    const external = Object.entries(externalSummary?.by_equipment || {})
      .find(([name]) => normalizedSystem(name) === system)?.[1]
    return [system, {
      total: items.length,
      normal: items.filter(item => item.status === 'NORMAL').length,
      warning: items.filter(item => item.status === 'WARNING').length,
      offline: items.filter(item => item.status === 'OFFLINE').length,
      noData: items.filter(item => item.status === 'NO DATA').length,
      averageAvailabilityPercent: Number(external?.average_sla_percent || 0)
    }]
  }))
}

export async function fetchMonitoringSnapshot(): Promise<MonitoringSnapshot> {
  const config = useRuntimeConfig()
  const baseUrl = String(config.monitoringApiUrl).replace(/\/$/, '')
  const mode: 'daily' | 'near_realtime' = String(config.monitoringReportMode).toLowerCase() === 'near_realtime'
    ? 'near_realtime'
    : 'daily'
  const endpoint = mode === 'near_realtime' ? '/realtime/all-equipment/report' : '/daily/all-equipment/report'
  const response = await $fetch<ExternalMonitoring>(`${baseUrl}${endpoint}`, {
    signal: AbortSignal.timeout(30000)
  })
  const stations = (response.equipment || []).map(station)
  const issueKeys = new Set((response.top_issues || []).map((item) => {
    const source = item.source || item
    return `${normalizedSystem(item.equipment || source.system)}|${normalizeStationName(item.name || source.station_name)}`
  }))
  const generatedAt = response.generated_at || ''

  return {
    generatedAtUtc: generatedAt,
    reportDate: reportDate(generatedAt, mode),
    syncedAt: new Date().toISOString(),
    reportMode: mode,
    windowStart: response.window_start_wib,
    windowEnd: response.window_end_wib,
    overallAverageSlaPercent: Number(response.summary?.overall?.average_sla_percent || 0),
    summary: summaryBySystem(stations, response.summary),
    stations,
    topIssues: stations.filter(item => issueKeys.has(`${item.system}|${normalizeStationName(item.stationName)}`))
  }
}

// Hasil tarikan terakhir (di memori), dipakai alert sistem untuk menampilkan
// penyebab kegagalan tanpa menunggu snapshot menjadi basi.
const monitoringSyncHealth = { lastAttemptAt: null as string | null, lastError: null as string | null, lastErrorAt: null as string | null }

export function monitoringSyncStatus() {
  return { ...monitoringSyncHealth }
}

export async function syncMonitoringSnapshot() {
  monitoringSyncHealth.lastAttemptAt = new Date().toISOString()
  let snapshot: MonitoringSnapshot
  try {
    snapshot = await fetchMonitoringSnapshot()
  } catch (error: any) {
    monitoringSyncHealth.lastError = String(error?.message || error)
    monitoringSyncHealth.lastErrorAt = new Date().toISOString()
    throw error
  }
  monitoringSyncHealth.lastError = null
  const data = await readData()
  preserveLastKnownPositions(snapshot, data.monitoring)
  updateOperationalStatusLogs(data, snapshot)
  clearResolvedIssueFollowUps(data, snapshot)
  data.monitoring = snapshot
  await writeData(data)
  return snapshot
}

/**
 * Snapshot perlu diperbarui bila jadwal tarikan harian (12.00 WIB) sudah lewat
 * tetapi belum berhasil hari ini, atau snapshot sudah lebih dari 30 jam
 * (tarikan kemarin terlewat). Sebelum 12.00 WIB laporan H-1 belum terbit,
 * jadi snapshot kemarin siang masih yang terbaru dan tidak dianggap basi.
 */
export function monitoringSnapshotIsStale(snapshot?: MonitoringSnapshot | null) {
  if (!snapshot?.syncedAt) return true
  const syncedAt = new Date(snapshot.syncedAt)
  if (!Number.isFinite(syncedAt.getTime())) return true
  const ageMs = Date.now() - syncedAt.getTime()
  if (snapshot.reportMode === 'near_realtime') return ageMs > 90 * 60 * 1000
  return dailySyncDue(snapshot.syncedAt) || ageMs > 30 * 60 * 60 * 1000
}

/**
 * Stasiun yang dipakai untuk status aloptama. HF Radar Array melaporkan tiap
 * site (High dan Low) sekaligus laporan arus gabungan per AOI; yang dipakai
 * hanya laporan "Combined", dan bila satu AOI punya Combined Low dan High,
 * Combined Low yang dipakai. Sistem lain tidak berubah.
 */
export function statusStations(stations: MonitoringStation[]) {
  const combined = stations.filter(item => item.system === 'HF RADAR ARRAY' && /combined/i.test(item.stationName))
  const prefix = (name: string) => (name.split('-')[0] ?? '').trim().toLowerCase()
  return stations.filter((item) => {
    if (item.system !== 'HF RADAR ARRAY') return true
    if (!/combined/i.test(item.stationName)) return false
    if (/high/i.test(item.stationName)) {
      return !combined.some(other => other !== item && /low/i.test(other.stationName) && prefix(other.stationName) === prefix(item.stationName))
    }
    return true
  })
}

let refreshInFlight: Promise<MonitoringSnapshot | null> | null = null
let lastFailedAt = 0
const RETRY_AFTER_FAILURE_MS = 10 * 60 * 1000

/** Satu tarikan pada satu waktu; setelah gagal, jeda 10 menit sebelum mencoba lagi. */
function refreshOnce() {
  if (refreshInFlight) return refreshInFlight
  if (Date.now() - lastFailedAt < RETRY_AFTER_FAILURE_MS) return Promise.resolve(null)
  refreshInFlight = syncMonitoringSnapshot()
    .catch((error) => {
      lastFailedAt = Date.now()
      console.error('[monitoring] pembaruan snapshot gagal:', error?.message || error)
      return null
    })
    .finally(() => { refreshInFlight = null })
  return refreshInFlight
}

/**
 * Snapshot monitoring untuk halaman. Halaman tidak pernah menunggu API
 * monitoring bila snapshot sudah ada: snapshot basi diperbarui di latar
 * belakang dan tampil pada kunjungan berikutnya. Hanya bila belum ada snapshot
 * sama sekali (instalasi baru) halaman menunggu tarikan pertama.
 */
export async function monitoringSnapshotForPage(data: MoamsData) {
  if (!data.monitoring) {
    await refreshOnce()
    return (await readData()).monitoring
  }
  if (monitoringSnapshotIsStale(data.monitoring)) void refreshOnce()
  return data.monitoring
}

function preserveLastKnownPositions(snapshot: MonitoringSnapshot, previous?: MonitoringSnapshot) {
  if (!previous) return
  for (const current of snapshot.stations) {
    if (current.latitude != null && current.longitude != null) continue
    const last = previous.stations.find(item =>
      item.system === current.system && normalizeStationName(item.stationName) === normalizeStationName(current.stationName)
    )
    if (last?.latitude == null || last?.longitude == null || (last.latitude === 0 && last.longitude === 0)) continue
    current.latitude = last.latitude
    current.longitude = last.longitude
    current.positionTimestamp = last.positionTimestamp || last.lastUpdate || null
  }
}

const inactiveStatuses = new Set(['OFFLINE', 'NO DATA', 'NO_DATA', 'INACTIVE'])

export function updateOperationalStatusLogs(data: MoamsData, snapshot: MonitoringSnapshot) {
  data.operationalStatusLogs ||= []
  let opened = 0
  let updated = 0
  let resolved = 0

  for (const monitoredStation of snapshot.stations) {
    for (const asset of matchingMonitoringAssets(monitoredStation, data.assets)) {
      const openLog = data.operationalStatusLogs.find(log => log.assetId === asset.id && !log.recoveredOn)
      const inactive = inactiveStatuses.has(monitoredStation.status)
      if (inactive) {
        if (openLog) {
          openLog.status = monitoredStation.status
          openLog.statuses = [...new Set([...(openLog.statuses || []), monitoredStation.status])]
          openLog.lastInactiveOn = snapshot.reportDate
          openLog.availabilityPercent = monitoredStation.availabilityPercent
          openLog.lastUpdate = monitoredStation.lastUpdate
          updated += 1
        } else {
          data.operationalStatusLogs.push({
            id: crypto.randomUUID(),
            assetId: asset.id,
            monitoringSystem: monitoredStation.system,
            stationName: monitoredStation.stationName,
            status: monitoredStation.status,
            statuses: [monitoredStation.status],
            startedOn: snapshot.reportDate,
            lastInactiveOn: snapshot.reportDate,
            detectedAt: snapshot.syncedAt,
            availabilityPercent: monitoredStation.availabilityPercent,
            lastUpdate: monitoredStation.lastUpdate
          })
          opened += 1
        }
      } else if (openLog) {
        openLog.recoveredOn = snapshot.reportDate
        openLog.resolvedAt = snapshot.syncedAt
        resolved += 1
      }
    }
  }

  return { opened, updated, resolved }
}

export function matchingMonitoringAsset(issue: MonitoringStation, assets: Asset[]) {
  return matchingMonitoringAssets(issue, assets)[0]
}

export function matchingMonitoringAssets(issue: MonitoringStation, semuaAset: Asset[]) {
  // Aloptama portable tidak dipantau sebagai bagian jaringan tetap.
  const assets = semuaAset.filter(asset => !asset.portable)
  const issueName = normalizeStationName(issue.stationName)
  const explicitlyLinked = assets.filter(asset =>
    asset.monitoringStationName &&
    normalizeStationName(asset.monitoringStationName) === issueName &&
    (!asset.monitoringSystem || normalizedSystem(asset.monitoringSystem) === issue.system)
  )
  if (explicitlyLinked.length) return explicitlyLinked
  return automaticallyMatchedAssets(issue, issueName, assets.filter(asset => !asset.monitoringStationName))
}

/**
 * Pencocokan otomatis dari kategori dan nama aset, untuk aset yang stasiunnya
 * belum dipilih di formulir. Aset yang sudah dipilih manual tidak ikut, supaya
 * pilihan pengguna tidak tertimpa atau terhubung ganda ke stasiun lain.
 */
function automaticallyMatchedAssets(issue: MonitoringStation, issueName: string, assets: Asset[]) {
  if (issue.system === 'HF RADAR ARRAY') {
    const issueTokens = hfRadarArrayTokens(issue.stationName, true)
    const arrayAsset = assets.find((asset) => {
      if (asset.category !== 'HF_RADAR_ARRAY') return false
      const assetTokens = hfRadarArrayTokens([asset.siteName, asset.name].filter(Boolean).join(' '))
      return [...issueTokens].filter(token => assetTokens.has(token)).length >= 2
    })
    return arrayAsset ? [arrayAsset] : []
  }

  if (issue.system === 'HF RADAR MONOPOLES') {
    const location = normalizeStationName(issue.locationName) || ({
      BALI: 'SELAT BALI',
      KALA: 'LABUAN BAJO',
      BADA: 'SELAT SUNDA',
      SEGA: 'SELAT LOMBOK'
    } as Record<string, string>)[issueName]
    if (!location) return []
    return assets.filter(asset =>
      asset.category === 'HF_RADAR_MONOPOLES' &&
      [asset.siteName, asset.name].some(value => normalizeStationName(value).includes(location))
    )
  }

  const asset = assets.find((asset) => {
    if (monitoringCategory(issue.system) !== grupMonitoringAset(asset)) return false
    return [asset.siteName, asset.name].some((value) => {
      const assetName = normalizeStationName(value)
      return assetName === issueName || (issueName.length >= 4 && assetName.includes(issueName))
    })
  })
  if (asset) return [asset]
  return tokenMatchedAssets(issue, assets)
}

/**
 * Cadangan bila nama stasiun dan nama aset tidak saling memuat, misalnya
 * stasiun "AWS Tigaras Danau Toba" dan aset "AWS Maritim Tigaras Toba".
 * Cocok bila seluruh kata pada nama yang lebih pendek (minimal dua kata)
 * ada pada nama yang lebih panjang, dan hanya satu aset yang memenuhinya.
 * VAWS tidak ikut: kapal dikenali dari nomornya, dan nama kapal bersaudara
 * seperti "KM Kirana" dan "KM Kirana III" terlalu mirip untuk ditebak.
 */
function tokenMatchedAssets(issue: MonitoringStation, assets: Asset[]) {
  if (issue.system === 'VAWS') return []
  const issueTokens = nameTokens(issue.stationName)
  const candidates = assets.filter((asset) => {
    if (monitoringCategory(issue.system) !== grupMonitoringAset(asset)) return false
    return [asset.siteName, asset.name].some((value) => {
      const assetTokens = nameTokens(value)
      const [shorter, longer] = assetTokens.size <= issueTokens.size ? [assetTokens, issueTokens] : [issueTokens, assetTokens]
      return shorter.size >= 2 && [...shorter].every(token => longer.has(token))
    })
  })
  return candidates.length === 1 ? candidates : []
}

export function nameTokens(value?: string) {
  return new Set(normalizeStationName(value).split(' ').filter(token => token.length >= 3))
}

function hfRadarArrayTokens(value: string, fromApi = false) {
  let normalized = normalizeStationName(value)
    .replace(/\bHF RADAR ARRAY\b/g, ' ')
    .replace(/\bAOI\s*(\d+)\b/g, 'A$1')
    .replace(/\bWEST SUMATRA\b/g, 'PADANG')
    .replace(/\bAL HAKIM\b/g, 'ALHAKIM')
    .replace(/\bANNAS\b/g, 'ANAS')
  const ignored = new Set(['HF', 'RADAR', 'ARRAY', 'PANTAI', 'STRAIT', 'COMBINED', 'LOW', 'HIGH'])
  return new Set(normalized.split(/\s+/).map((token) => {
    if (fromApi && token.length > 4 && /[LH]$/.test(token)) return token.slice(0, -1)
    return token
  }).filter(token => token && !ignored.has(token) && !/^A\d+$/.test(token)))
}

/** Sistem monitoring API yang semestinya dipakai aset ini (AWS Maritim dikenali dari kode AWSM-). */
export function monitoringSystemForAsset(asset?: { category?: string; code?: string } | null) {
  return monitoringSystemForCategory(grupMonitoringAset(asset))
}

/** Sistem monitoring API untuk kelompok aset (kategori, atau AWS_MARITIM untuk aset AWSM-). */
export function monitoringSystemForCategory(category?: string) {
  return ({
    AWS_MARITIM: 'AWS CENTER',
    HF_RADAR_ARRAY: 'HF RADAR ARRAY',
    HF_RADAR_MONOPOLES: 'HF RADAR MONOPOLES',
    RADAR_MARITIM: 'X-BAND',
    MAWS: 'MAWS',
    VAWS: 'VAWS'
  } as Record<string, string>)[String(category || '')] || null
}

function monitoringCategory(system: string) {
  return ({
    'AWS CENTER': 'AWS_MARITIM',
    'HF RADAR ARRAY': 'HF_RADAR_ARRAY',
    'HF RADAR MONOPOLES': 'HF_RADAR_MONOPOLES',
    'X-BAND': 'RADAR_MARITIM'
  } as Record<string, string>)[system] || system
}

/**
 * Menghapus catatan tindak lanjut aset yang sudah pulih. Mengikuti definisi
 * Top Issues di dashboard (setiap aset yang tidak NORMAL), bukan daftar
 * top_issues pilihan API: dulu catatan pada aset yang tidak tercantum di
 * daftar itu, termasuk aset tanpa stasiun di API, terhapus setiap sinkronisasi
 * walaupun masalahnya belum selesai.
 */
export function clearResolvedIssueFollowUps(data: MoamsData, snapshot: MonitoringSnapshot) {
  const recoveredAssetIds = new Set(
    snapshot.stations
      .filter(station => station.status === 'NORMAL')
      .flatMap(station => matchingMonitoringAssets(station, data.assets).map(asset => asset.id))
  )
  let cleared = 0
  for (const asset of data.assets) {
    if (!asset.issueFollowUp || !recoveredAssetIds.has(asset.id)) continue
    asset.issueFollowUp = ''
    asset.issueFollowUpBy = undefined
    asset.issueFollowUpUpdatedAt = undefined
    asset.updatedAt = new Date().toISOString()
    cleared += 1
  }
  return cleared
}

export function normalizeStationName(value?: string) {
  return (value || '')
    .replace(/^#\d+\s*-\s*/i, '')
    .replace(/^(MAWS|VAWS|AWS(?:\s+MARITIM)?|X[\s-]?BAND\s+RADAR|RADAR\s+MARITIM)\s+/i, '')
    .replace(/^(PELABUHAN|DISTRIK\s+NAVIGASI(?:\s+KELAS\s+[IVX]+)?)\s+/i, '')
    .replace(/[^a-z0-9]+/gi, ' ')
    .trim()
    .toUpperCase()
}
