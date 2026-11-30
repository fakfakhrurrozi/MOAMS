import { requireUser } from '../../utils/auth'
import { assertBackdateRange, esSearchMaws, toIsoRange } from '../../utils/es-performance'
import { MAWS_COORDINATES, MAWS_QC_PARAMETERS } from '../../../shared/maws-coordinates'

const QC_FIELDS = MAWS_QC_PARAMETERS.map(param => `${param}_QC`)

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const query = getQuery(event)
  const startTime = toIsoRange(String(query.start || ''), false)
  const endTime = toIsoRange(String(query.end || ''), true)
  if (!startTime || !endTime) throw createError({ statusCode: 400, statusMessage: 'start dan end wajib diisi' })
  assertBackdateRange(startTime)

  const qcAggs: Record<string, any> = {}
  for (const field of QC_FIELDS) {
    qcAggs[`${field}_valid`] = {
      filter: { bool: { must: [{ exists: { field } }], must_not: [{ terms: { [field]: [0, 9] } }] } }
    }
  }

  const esQuery = {
    size: 0,
    aggs: { stations: { terms: { field: 'station_name', size: 100 }, aggs: qcAggs } },
    query: { bool: { filter: [{ range: { MESSAGEDATE: { gte: startTime, lte: endTime } } }] } }
  }

  const perStation = new Map<string, Record<string, number>>()
  try {
    const result = await esSearchMaws(esQuery)
    const buckets = result?.aggregations?.stations?.buckets || []
    for (const bucket of buckets) {
      const name = String(bucket.key || '').trim().toUpperCase()
      const total = bucket.doc_count || 0
      const row: Record<string, number> = {}
      for (const param of MAWS_QC_PARAMETERS) {
        const valid = bucket[`${param}_QC_valid`]?.doc_count || 0
        row[param] = total > 0 ? Math.round((valid / total) * 1000) / 10 : 0
      }
      perStation.set(name, row)
    }
  } catch (error: any) {
    throw createError({ statusCode: 502, statusMessage: `Gagal mengambil QC performance MAWS: ${error?.message || error}` })
  }

  const stations = Object.keys(MAWS_COORDINATES).map(name => ({
    station: name,
    ...Object.fromEntries(MAWS_QC_PARAMETERS.map(param => [param, perStation.get(name)?.[param] ?? 0]))
  }))

  return { parameters: MAWS_QC_PARAMETERS, stations }
})
