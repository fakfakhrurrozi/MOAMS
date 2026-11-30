import { distanceKm } from '~~/shared/geo'
import { BACKDATE_MAX_DAYS, backdateStart } from '~~/shared/monitoring-window'
import { VAWS_VESSEL_MAP } from '~~/shared/vaws-vessels'
import { vesselName } from '~~/shared/vaws-vessels-lookup'
import { vawsAssetFinder } from '../../utils/vaws-assets'
import { requireUser } from '../../utils/auth'
import { assertEsConfigured } from '../../utils/es-performance'
import { readData } from '../../utils/store'
import { fetchTrajectoryFromElasticsearch } from '../../utils/vaws-sync'
import { queryTrajectoryPoints, trajectoryRetentionDays, trajectoryStats } from '../../utils/vaws-trajectory'

const MAX_RANGE_DAYS = BACKDATE_MAX_DAYS

export default defineEventHandler(async (event) => {
  await requireUser(event)
  // Data tersimpan hanya terisi bila sinkronisasi Elasticsearch berjalan.
  assertEsConfigured()
  const query = getQuery(event)
  const imei = String(query.imei || '').trim()
  if (!imei || !VAWS_VESSEL_MAP[imei]) {
    throw createError({ statusCode: 400, statusMessage: 'Kapal VAWS tidak dikenal' })
  }

  const now = Date.now()
  const to = query.to ? Date.parse(String(query.to)) : now
  const from = query.from ? Date.parse(String(query.from)) : to - 24 * 3600 * 1000
  if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to) {
    throw createError({ statusCode: 400, statusMessage: 'Rentang waktu trajectory tidak valid' })
  }
  if (to - from > MAX_RANGE_DAYS * 86400 * 1000) {
    throw createError({ statusCode: 400, statusMessage: `Rentang trajectory maksimal ${MAX_RANGE_DAYS} hari` })
  }
  if (from < backdateStart(now)) {
    throw createError({
      statusCode: 400,
      statusMessage: `Trajectory hanya tersimpan ${BACKDATE_MAX_DAYS} hari terakhir. Pilih waktu mulai yang lebih baru.`
    })
  }

  // Rentang di dalam masa simpan dibaca dari penyimpanan lokal; rentang yang
  // lebih tua dari itu diambil langsung dari Elasticsearch.
  const stats = await trajectoryStats()
  const storedFrom = stats.oldest ? Date.parse(stats.oldest) : Number.POSITIVE_INFINITY
  const useStore = from >= storedFrom
  const points = useStore
    ? await queryTrajectoryPoints(new Date(from), new Date(to), imei)
    : (await fetchTrajectoryFromElasticsearch({ from: new Date(from), to: new Date(to), imei, maxDocuments: 5000 })).points

  let travelledKm = 0
  let maxGapMinutes = 0
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1]!
    const current = points[index]!
    travelledKm += distanceKm(previous.lat, previous.lon, current.lat, current.lon)
    maxGapMinutes = Math.max(maxGapMinutes, (Date.parse(current.messageDate) - Date.parse(previous.messageDate)) / 60000)
  }

  const data = await readData()
  const { asset, assetCode } = vawsAssetFinder(data.assets)(imei, points.find(point => point.bmkgId)?.bmkgId)

  return {
    imei,
    vessel: vesselName(imei),
    assetId: asset?.id || null,
    assetCode,
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
    source: useStore ? 'TRAJECTORY' : 'ELASTICSEARCH',
    retentionDays: trajectoryRetentionDays(),
    summary: {
      points: points.length,
      firstReport: points[0]?.messageDate || null,
      lastReport: points[points.length - 1]?.messageDate || null,
      travelledKm: Math.round(travelledKm * 10) / 10,
      maxGapMinutes: Math.round(maxGapMinutes)
    },
    points
  }
})
