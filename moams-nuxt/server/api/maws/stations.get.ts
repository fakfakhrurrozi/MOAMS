import { requireUser } from '../../utils/auth'
import { assertBackdateRange, esSearchMaws } from '../../utils/es-performance'
import { MAWS_COORDINATES } from '../../../shared/maws-coordinates'

const QC_FIELDS = [
  'temperature_QC', 'pressure_QC', 'ph_sea_QC',
  'wind_direction_QC', 'wind_force_QC', 'rr_QC',
  'avg_relative_humidity_QC', 'sea_temperature_QC'
]
const RAW_FIELDS = [
  'temperature', 'pressure', 'ph_sea',
  'wind_direction', 'wind_force', 'rr',
  'avg_relative_humidity', 'sea_temperature'
]

function calculateExpectedMaws(endDate: Date) {
  const startOfDay = new Date(Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth(), endDate.getUTCDate()))
  const minutesSinceMidnight = Math.floor((endDate.getTime() - startOfDay.getTime()) / 60000)
  return Math.min(Math.floor(minutesSinceMidnight / 10) + 1, 144)
}

function fieldValue(fields: Record<string, any> | undefined, key: string) {
  const value = fields?.[key]
  return Array.isArray(value) ? value[0] ?? null : value ?? null
}

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const query = getQuery(event)
  const dateParam = String(query.date || new Date().toISOString().slice(0, 10))
  const now = new Date()
  const isToday = dateParam === now.toISOString().slice(0, 10)

  const startTime = `${dateParam}T00:00:00.000Z`
  assertBackdateRange(startTime)
  const endDate = isToday ? now : new Date(`${dateParam}T23:59:59.000Z`)
  const endTime = endDate.toISOString().replace(/\.\d+Z$/, '.000Z')
  const expected = calculateExpectedMaws(endDate)

  const esQuery = {
    size: 0,
    aggs: {
      stations: {
        terms: { field: 'station_name', size: 100 },
        aggs: {
          latest_data: {
            top_hits: {
              size: 1,
              sort: [{ MESSAGEDATE: { order: 'desc' } }],
              _source: ['station_name', 'MESSAGEDATE'],
              fields: [...QC_FIELDS, ...RAW_FIELDS]
            }
          }
        }
      }
    },
    query: { bool: { filter: [{ range: { MESSAGEDATE: { gte: startTime, lte: endTime } } }] } }
  }

  const stationData = new Map<string, any>()
  try {
    const result = await esSearchMaws(esQuery)
    const buckets = result?.aggregations?.stations?.buckets || []
    for (const bucket of buckets) {
      const name = String(bucket.key || '').trim().toUpperCase()
      const jumlahData = bucket.doc_count || 0
      const hit = bucket.latest_data?.hits?.hits?.[0]
      const source = hit?._source || {}
      const fields = hit?.fields || {}
      const messageDate = source.MESSAGEDATE || null
      const qc: Record<string, any> = {}
      for (const key of QC_FIELDS) qc[key.replace('_QC', '')] = fieldValue(fields, key)
      const raw: Record<string, any> = {}
      for (const key of RAW_FIELDS) raw[key] = fieldValue(fields, key)
      stationData.set(name, { jumlahData, messageDate, qc, raw })
    }
  } catch (error: any) {
    throw createError({ statusCode: 502, statusMessage: `Gagal mengambil data MAWS: ${error?.message || error}` })
  }

  const stations = Object.keys(MAWS_COORDINATES).map((name) => {
    const data = stationData.get(name)
    const jumlahData = data?.jumlahData || 0
    const akurasi = Math.round(Math.min((jumlahData / expected) * 100, 100) * 100) / 100
    let status: 'ON' | 'OFF'
    if (isToday) {
      const delayMinutes = data?.messageDate ? (now.getTime() - new Date(data.messageDate).getTime()) / 60000 : Infinity
      status = delayMinutes <= 30 ? 'ON' : 'OFF'
    } else {
      status = akurasi >= 20 ? 'ON' : 'OFF'
    }
    const [lat, lon] = MAWS_COORDINATES[name]!
    return {
      station: name,
      lat,
      lon,
      jumlahData,
      akurasi,
      status,
      messageDate: data?.messageDate || null,
      qc: data?.qc || {},
      raw: data?.raw || {}
    }
  })

  const online = stations.filter(item => item.status === 'ON').length
  const offline = stations.length - online

  return {
    date: dateParam,
    isToday,
    expected,
    totalStation: stations.length,
    online,
    offline,
    onlinePercent: Math.round((online / stations.length) * 100),
    lastUpdate: stations.reduce<string | null>((latest, item) => {
      if (!item.messageDate) return latest
      if (!latest || item.messageDate > latest) return item.messageDate
      return latest
    }, null),
    stations
  }
})
