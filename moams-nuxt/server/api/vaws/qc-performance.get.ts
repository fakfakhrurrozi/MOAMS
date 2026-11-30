import { requireUser } from '../../utils/auth'
import { assertBackdateRange, esSearchVaws, toIsoRange } from '../../utils/es-performance'
import { VAWS_VESSEL_MAP, VAWS_QC_PARAMETERS } from '../../../shared/vaws-vessels'

const ES_QC_FIELD: Record<string, string> = {
  wind_force: 'rws_QC',
  wind_direction: 'rwd_QC',
  sea_temperature: 'sea_temperature_QC',
  temperature: 'temperature_QC',
  relative_humidity_alti: 'relative_humidity_alti_QC',
  pressure: 'pressure_QC'
}

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const query = getQuery(event)
  const startTime = toIsoRange(String(query.start || ''), false)
  const endTime = toIsoRange(String(query.end || ''), true)
  if (!startTime || !endTime) throw createError({ statusCode: 400, statusMessage: 'start dan end wajib diisi' })
  assertBackdateRange(startTime)

  const qcAggs: Record<string, any> = {}
  for (const param of VAWS_QC_PARAMETERS) {
    const field = String(ES_QC_FIELD[param])
    qcAggs[`${param}_valid`] = {
      filter: { bool: { must: [{ exists: { field } }], must_not: [{ terms: { [field]: [0, 9] } }] } }
    }
  }

  const esQuery = {
    size: 0,
    aggs: { vessels: { terms: { field: 'imei', size: 100 }, aggs: qcAggs } },
    query: { bool: { filter: [{ range: { MESSAGEDATE: { gte: startTime, lte: endTime } } }] } }
  }

  const perVessel = new Map<string, Record<string, number>>()
  try {
    const result = await esSearchVaws(esQuery)
    const buckets = result?.aggregations?.vessels?.buckets || []
    for (const bucket of buckets) {
      const imei = String(bucket.key || '')
      const total = bucket.doc_count || 0
      const row: Record<string, number> = {}
      for (const param of VAWS_QC_PARAMETERS) {
        const valid = bucket[`${param}_valid`]?.doc_count || 0
        row[param] = total > 0 ? Math.round((valid / total) * 1000) / 10 : 0
      }
      perVessel.set(imei, row)
    }
  } catch (error: any) {
    throw createError({ statusCode: 502, statusMessage: `Gagal mengambil QC performance VAWS: ${error?.message || error}` })
  }

  const vessels = Object.entries(VAWS_VESSEL_MAP).map(([imei, name]) => ({
    vessel: name,
    ...Object.fromEntries(VAWS_QC_PARAMETERS.map(param => [param, perVessel.get(imei)?.[param] ?? 0]))
  }))

  return { parameters: VAWS_QC_PARAMETERS, vessels }
})
