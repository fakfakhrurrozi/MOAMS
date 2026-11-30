import { requireUser } from '../../utils/auth'
import { esSearchMaws } from '../../utils/es-performance'

const TARGET_PER_DAY = 144
const ALERT_THRESHOLD_COUNT = 20

export default defineEventHandler(async (event): Promise<any> => {
  await requireUser(event)

  const esQuery = {
    size: 0,
    aggs: {
      per_day: {
        date_histogram: { field: 'MESSAGEDATE', calendar_interval: 'day', format: 'yyyy-MM-dd', order: { _key: 'asc' } },
        aggs: {
          per_station: {
            terms: { field: 'station_name', size: 100 },
            aggs: { jumlah_data: { value_count: { field: 'MESSAGEDATE' } } }
          }
        }
      }
    },
    // now-29d/d sampai sekarang berarti tepat 30 hari kalender termasuk hari
    // ini, sama dengan batas backdate monitoring. now-30d/d dahulu menghasilkan
    // 31 batang karena hari ke-30 ikut terhitung utuh.
    query: { bool: { filter: [{ range: { MESSAGEDATE: { gte: 'now-29d/d', lte: 'now' } } }] } }
  }

  try {
    const result: any = await esSearchMaws(esQuery)
    const buckets = result?.aggregations?.per_day?.buckets || []
    const days = buckets.map((dayBucket: any) => {
      const stationBuckets = dayBucket.per_station?.buckets || []
      const akurasiList: number[] = []
      let onlineCount = 0
      for (const stationBucket of stationBuckets) {
        const jumlah = stationBucket.jumlah_data?.value || 0
        const akurasi = Math.round((jumlah / TARGET_PER_DAY) * 10000) / 100
        akurasiList.push(akurasi)
        if (akurasi >= 20) onlineCount += 1
      }
      const avgAkurasi = akurasiList.length
        ? Math.round((akurasiList.reduce((sum, value) => sum + value, 0) / akurasiList.length) * 100) / 100
        : 0
      return {
        date: dayBucket.key_as_string,
        totalStation: stationBuckets.length,
        onlineStation: onlineCount,
        avgAkurasi
      }
    })
    return { alertThreshold: ALERT_THRESHOLD_COUNT, days }
  } catch (error: any) {
    throw createError({ statusCode: 502, statusMessage: `Gagal mengambil trend MAWS: ${error?.message || error}` })
  }
})
