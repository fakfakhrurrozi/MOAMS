import { bearingDegrees, compassLabel, distanceKm } from '~~/shared/geo'
import { VAWS_VESSEL_MAP } from '~~/shared/vaws-vessels'
import { vesselName, vesselNumber } from '~~/shared/vaws-vessels-lookup'
import { vawsAssetFinder } from '../../utils/vaws-assets'
import { requireUser } from '../../utils/auth'
import { matchingMonitoringAssets } from '../../utils/monitoring'
import { presentAssetSummary } from '../../utils/presenters'
import { readData } from '../../utils/store'
import { estimatePosition } from '../../utils/vaws-position'
import { fetchTrajectoryFromElasticsearch } from '../../utils/vaws-sync'
import { queryTrajectoryPoints, readTrajectorySyncState, trajectoryStats, type TrajectoryPoint } from '../../utils/vaws-trajectory'

const DEFAULT_LIMIT = 10
const MAX_LIMIT = 25
const DEFAULT_WINDOW_HOURS = 3
const MAX_WINDOW_HOURS = 12
const MAX_ELASTICSEARCH_DOCUMENTS = 20000
// Trajectory tersimpan boleh tertinggal sedikit dari "sekarang" karena
// sinkronisasi berjalan tiap 15 menit dan laporan masuk ke sumber dengan jeda.
const SYNC_LAG_TOLERANCE_MS = 45 * 60 * 1000

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const query = getQuery(event)

  const latitude = Number(query.lat)
  const longitude = Number(query.lon)
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
    || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw createError({ statusCode: 400, statusMessage: 'Koordinat kejadian tidak valid' })
  }
  const limit = Math.min(Math.max(Math.round(Number(query.limit) || DEFAULT_LIMIT), 1), MAX_LIMIT)
  const windowHours = Math.min(Math.max(Math.round(Number(query.windowHours) || DEFAULT_WINDOW_HOURS), 1), MAX_WINDOW_HOURS)

  let incidentTime: number | undefined
  if (query.time) {
    incidentTime = Date.parse(String(query.time))
    if (!Number.isFinite(incidentTime)) {
      throw createError({ statusCode: 400, statusMessage: 'Waktu kejadian tidak valid' })
    }
  }

  const data = await readData()

  // ---- Aloptama tetap (semua kategori selain VAWS yang berpindah posisi)
  const stationByAssetId = new Map<string, any>()
  for (const station of data.monitoring?.stations || []) {
    for (const asset of matchingMonitoringAssets(station, data.assets)) {
      if (!stationByAssetId.has(asset.id)) stationByAssetId.set(asset.id, station)
    }
  }

  const fixedCandidates = data.assets
    .filter(asset => asset.category !== 'VAWS' && !asset.portable)
    .map(asset => ({ asset, lat: Number(asset.latitude), lon: Number(asset.longitude) }))
    .filter(item => Number.isFinite(item.lat) && Number.isFinite(item.lon) && !(item.lat === 0 && item.lon === 0))

  const fixed = fixedCandidates
    .map(({ asset, lat, lon }) => {
      const summary = presentAssetSummary(asset, data)
      const station = stationByAssetId.get(asset.id)
      const bearing = bearingDegrees(latitude, longitude, lat, lon)
      return {
        id: asset.id,
        code: summary.code,
        name: summary.name,
        siteName: summary.siteName,
        categoryLabel: summary.categoryLabel,
        regencyLabel: summary.regencyLabel,
        provinceLabel: summary.provinceLabel,
        statusLabel: summary.statusLabel,
        latitude: lat,
        longitude: lon,
        distance: distanceKm(latitude, longitude, lat, lon),
        bearing,
        direction: compassLabel(bearing),
        monitoringSystem: station?.system || '',
        monitoringStatus: station?.status || 'NO DATA',
        availabilityPercent: station?.availabilityPercent ?? null
      }
    })
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit)
    .map(({ distance, ...item }) => ({ ...item, distanceKm: Math.round(distance * 10) / 10 }))

  // ---- VAWS pada waktu kejadian
  let vaws: Record<string, any> | null = null
  if (incidentTime !== undefined) {
    const windowMs = windowHours * 3600 * 1000
    const windowStart = incidentTime - windowMs
    const windowEnd = incidentTime + windowMs
    vaws = {
      time: new Date(incidentTime).toISOString(),
      windowHours,
      vesselsTotal: Object.keys(VAWS_VESSEL_MAP).length,
      vesselsInWindow: 0,
      source: null,
      vessels: [],
      error: null
    }

    try {
      // Trajectory tersimpan dipakai bila mencakup seluruh jendela waktu;
      // kejadian yang lebih tua dari masa simpan diambil dari Elasticsearch.
      const [stats, state] = await Promise.all([trajectoryStats(), readTrajectorySyncState()])
      const storedFrom = stats.oldest ? Date.parse(stats.oldest) : Number.POSITIVE_INFINITY
      const storedUntil = Date.parse(state.lastMessageDate || stats.newest || '')
      const storeCovers = storedFrom <= windowStart
        && Number.isFinite(storedUntil)
        && storedUntil >= Math.min(windowEnd, Date.now()) - SYNC_LAG_TOLERANCE_MS

      let points: TrajectoryPoint[]
      if (storeCovers) {
        vaws.source = 'TRAJECTORY'
        points = await queryTrajectoryPoints(new Date(windowStart), new Date(windowEnd))
      } else {
        vaws.source = 'ELASTICSEARCH'
        points = (await fetchTrajectoryFromElasticsearch({
          from: new Date(windowStart),
          to: new Date(windowEnd),
          maxDocuments: MAX_ELASTICSEARCH_DOCUMENTS
        })).points
      }

      const byImei = new Map<string, TrajectoryPoint[]>()
      for (const point of points) {
        const list = byImei.get(point.imei)
        if (list) list.push(point)
        else byImei.set(point.imei, [point])
      }

      const findAsset = vawsAssetFinder(data.assets)

      vaws.vesselsInWindow = byImei.size
      vaws.vessels = [...byImei.entries()]
        .map(([imei, reports]) => {
          const position = estimatePosition(reports, incidentTime!)
          if (!position) return null
          const { asset, assetCode } = findAsset(imei, reports.find(report => report.bmkgId)?.bmkgId)
          const bearing = bearingDegrees(latitude, longitude, position.lat, position.lon)
          return {
            imei,
            vessel: vesselName(imei),
            vesselNumber: vesselNumber(imei),
            assetId: asset?.id || null,
            assetCode,
            latitude: Math.round(position.lat * 100000) / 100000,
            longitude: Math.round(position.lon * 100000) / 100000,
            distance: distanceKm(latitude, longitude, position.lat, position.lon),
            bearing,
            direction: compassLabel(bearing),
            basis: position.basis,
            reportTime: position.reportTime,
            reportBefore: position.reportBefore,
            reportAfter: position.reportAfter,
            gapMinutes: position.gapMinutes,
            speedKnots: position.speedKnots,
            courseDegrees: position.courseDegrees,
            weather: position.weather,
            reportsInWindow: reports.length
          }
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
        .sort((a, b) => a.distance - b.distance)
        .slice(0, limit)
        .map(({ distance, ...item }) => ({ ...item, distanceKm: Math.round(distance * 10) / 10 }))
    } catch (error: any) {
      // Gangguan sumber data VAWS tidak boleh menggagalkan pencarian aloptama tetap.
      vaws.error = `Data VAWS tidak dapat diambil saat ini: ${error?.message || error}`
    }
  }

  return {
    target: { latitude, longitude },
    limit,
    fixedTotal: fixedCandidates.length,
    fixed,
    monitoring: {
      reportDate: data.monitoring?.reportDate || null,
      syncedAt: data.monitoring?.syncedAt || null
    },
    vaws
  }
})
