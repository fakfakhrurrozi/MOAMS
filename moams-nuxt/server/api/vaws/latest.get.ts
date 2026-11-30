import { requireUser } from '../../utils/auth'
import { esSearchVaws } from '../../utils/es-performance'
import { BACKDATE_MAX_DAYS } from '../../../shared/monitoring-window'
import { VAWS_VESSEL_MAP } from '../../../shared/vaws-vessels'

// Flag QC laporan terakhir, dipakai grid status QC pada halaman Performance.
const QC_FIELDS: Record<string, string> = {
  wind_force: 'rws_QC',
  wind_direction: 'rwd_QC',
  sea_temperature: 'sea_temperature_QC',
  temperature: 'temperature_QC',
  relative_humidity_alti: 'relative_humidity_alti_QC',
  pressure: 'pressure_QC'
}

function statusFromDelayHours(delayHours: number): 'ON' | 'OFF' | 'DOCKING' {
  if (delayHours <= 3) return 'ON'
  if (delayHours <= 24) return 'OFF'
  return 'DOCKING'
}

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const query = getQuery(event)
  // Dibatasi masa simpan monitoring: kapal yang tidak melapor lebih dari itu
  // memang sudah di luar jangkauan data yang bisa ditampilkan MOAMS.
  const lookbackDays = Math.min(Number(query.lookbackDays) || BACKDATE_MAX_DAYS, BACKDATE_MAX_DAYS)

  const esQuery = {
    size: 0,
    aggs: {
      vessels: {
        terms: { field: 'imei', size: 100 },
        aggs: {
          latest: {
            top_hits: {
              size: 1,
              sort: [{ MESSAGEDATE: { order: 'desc' } }],
              fields: ['imei', 'lat', 'lon', 'MESSAGEDATE', ...Object.values(QC_FIELDS)],
              _source: false
            }
          }
        }
      }
    },
    query: { range: { MESSAGEDATE: { gte: `now-${lookbackDays}d`, lte: 'now' } } }
  }

  const latestByImei = new Map<string, any>()
  try {
    const result = await esSearchVaws(esQuery)
    const buckets = result?.aggregations?.vessels?.buckets || []
    for (const bucket of buckets) {
      const imei = String(bucket.key || '')
      const hit = bucket.latest?.hits?.hits?.[0]
      const fields = hit?.fields || {}
      const messageDate = fields.MESSAGEDATE?.[0] || null
      const qc: Record<string, number | null> = {}
      for (const [param, field] of Object.entries(QC_FIELDS)) {
        const value = Number(fields[field]?.[0])
        qc[param] = Number.isFinite(value) ? value : null
      }
      latestByImei.set(imei, {
        lat: fields.lat?.[0] ?? null,
        lon: fields.lon?.[0] ?? null,
        messageDate,
        qc
      })
    }
  } catch (error: any) {
    throw createError({ statusCode: 502, statusMessage: `Gagal mengambil status VAWS: ${error?.message || error}` })
  }

  const now = Date.now()
  const vessels = Object.entries(VAWS_VESSEL_MAP).map(([imei, name]) => {
    const data = latestByImei.get(imei)
    const messageDate = data?.messageDate || null
    const delayHours = messageDate ? (now - new Date(messageDate).getTime()) / 3600000 : Infinity
    return {
      imei,
      vessel: name,
      lat: data?.lat ?? null,
      lon: data?.lon ?? null,
      messageDate,
      qc: data?.qc || {},
      status: messageDate ? statusFromDelayHours(delayHours) : 'DOCKING'
    }
  })

  const on = vessels.filter(item => item.status === 'ON').length
  const off = vessels.filter(item => item.status === 'OFF').length
  const docking = vessels.filter(item => item.status === 'DOCKING').length

  return { total: vessels.length, on, off, docking, vessels }
})
