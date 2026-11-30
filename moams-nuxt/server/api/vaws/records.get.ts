import { requireUser } from '../../utils/auth'
import { assertBackdateRange, esSearchVaws, toIsoRange } from '../../utils/es-performance'
import { VAWS_VESSEL_MAP } from '../../../shared/vaws-vessels'

const FIELDS = [
  'imei', 'lon', 'lat', 'MESSAGEDATE',
  'rws', 'rwd', 'sea_temperature', 'temperature', 'relative_humidity_alti', 'pressure',
  'rws_QC', 'rwd_QC', 'sea_temperature_QC', 'temperature_QC', 'relative_humidity_alti_QC', 'pressure_QC'
]

const MAX_DOCS = 20000

function safeVal(fields: Record<string, any> | undefined, key: string) {
  const value = fields?.[key]
  const raw = Array.isArray(value) ? value[0] : value
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'string' && ['none', 'null', 'nan', 'n/a', ''].includes(raw.trim().toLowerCase())) return null
  return raw
}

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const query = getQuery(event)
  const startTime = toIsoRange(String(query.start || ''), false)
  const endTime = toIsoRange(String(query.end || ''), true)
  if (!startTime || !endTime) throw createError({ statusCode: 400, statusMessage: 'start dan end wajib diisi' })
  assertBackdateRange(startTime)

  const rows: any[] = []
  let searchAfter: any[] | undefined

  try {
    while (rows.length < MAX_DOCS) {
      const esQuery: Record<string, any> = {
        size: 1000,
        sort: [{ MESSAGEDATE: { order: 'asc' } }, { _doc: { order: 'asc' } }],
        fields: FIELDS,
        _source: false,
        query: { range: { MESSAGEDATE: { gte: startTime, lte: endTime } } }
      }
      if (searchAfter) esQuery.search_after = searchAfter

      const result = await esSearchVaws(esQuery)
      const hits = result?.hits?.hits || []
      if (!hits.length) break

      for (const hit of hits) {
        const fields = hit.fields || {}
        const imei = String(safeVal(fields, 'imei') || '')
        const lat = Number(safeVal(fields, 'lat'))
        const lon = Number(safeVal(fields, 'lon'))
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue

        const seaTempK = safeVal(fields, 'sea_temperature')
        const airTempK = safeVal(fields, 'temperature')
        const pressurePa = safeVal(fields, 'pressure')

        rows.push({
          imei,
          vessel: VAWS_VESSEL_MAP[imei] || 'Unknown Vessel',
          lat,
          lon,
          messageDate: safeVal(fields, 'MESSAGEDATE'),
          windForce: safeVal(fields, 'rws'),
          windDirection: safeVal(fields, 'rwd'),
          seaTemperature: seaTempK !== null ? Math.round((Number(seaTempK) - 273.15) * 100) / 100 : null,
          temperature: airTempK !== null ? Math.round((Number(airTempK) - 273.15) * 100) / 100 : null,
          relativeHumidity: safeVal(fields, 'relative_humidity_alti'),
          pressure: pressurePa !== null ? Math.round((Number(pressurePa) / 100) * 100) / 100 : null,
          qc: {
            windForce: safeVal(fields, 'rws_QC'),
            windDirection: safeVal(fields, 'rwd_QC'),
            seaTemperature: safeVal(fields, 'sea_temperature_QC'),
            temperature: safeVal(fields, 'temperature_QC'),
            relativeHumidity: safeVal(fields, 'relative_humidity_alti_QC'),
            pressure: safeVal(fields, 'pressure_QC')
          }
        })
      }

      if (hits.length < 1000) break
      searchAfter = hits[hits.length - 1].sort
    }
  } catch (error: any) {
    throw createError({ statusCode: 502, statusMessage: `Gagal mengambil data VAWS: ${error?.message || error}` })
  }

  return { count: rows.length, records: rows }
})
