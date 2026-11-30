import { DAY_MS } from '../../shared/monitoring-window'
import { assertBackdateRange } from './es-performance'
import type { ReportSyncState } from './report-store'

export const HOUR_MS = 3600 * 1000
// Laporan jam H..H+1 terbit sekitar H+2 lewat 5 menit, jadi laporan terbaru
// wajar berumur 65 hingga 125 menit. Lewat dari itu, laporannya terlambat.
const REPORT_LATE_MINUTES = 135

/**
 * Rentang jam yang ditampilkan halaman monitoring berbasis laporan API.
 * - Tanpa `date`: 24 jam terakhir yang laporannya semestinya sudah terbit.
 * - Dengan `date` (YYYY-MM-DD, kalender WIB): satu hari penuh, paling jauh
 *   30 hari ke belakang.
 */
export function reportWindow(state: ReportSyncState, rawDate: unknown, now = Date.now()) {
  const date = typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : ''
  const latestStoredEnd = state.lastHourStart ? Date.parse(state.lastHourStart) + HOUR_MS : 0
  const latestExpectedEnd = Math.floor((now - 10 * 60 * 1000) / HOUR_MS) * HOUR_MS - HOUR_MS
  const rollingEnd = Math.min(Math.max(latestExpectedEnd, latestStoredEnd), Math.floor(now / HOUR_MS) * HOUR_MS)

  let rangeStart = rollingEnd - 24 * HOUR_MS
  let rangeEnd = rollingEnd
  if (date) {
    const dayStart = Date.parse(`${date}T00:00:00+07:00`)
    if (!Number.isFinite(dayStart) || dayStart > now) {
      throw createError({ statusCode: 400, statusMessage: 'Tanggal tidak valid atau belum terjadi.' })
    }
    assertBackdateRange(new Date(dayStart).toISOString())
    rangeStart = dayStart
    rangeEnd = Math.min(dayStart + DAY_MS, rollingEnd)
  }

  const buckets: number[] = []
  for (let time = rangeStart; time < rangeEnd; time += HOUR_MS) buckets.push(time)

  const lagMinutes = latestStoredEnd ? Math.round((now - latestStoredEnd) / 60000) : null
  return {
    date,
    rangeStart,
    rangeEnd,
    buckets,
    latestReport: {
      hourStart: state.lastHourStart,
      lagMinutes,
      late: lagMinutes === null || lagMinutes > REPORT_LATE_MINUTES
    }
  }
}
