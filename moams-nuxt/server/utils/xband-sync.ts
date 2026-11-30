import { createReportSync, monitoringApiBase } from './report-sync'
import { xbandStore, type XbandReport } from './xband-store'

/**
 * Menarik laporan X-Band dari API monitoring dan menyimpannya.
 *
 * Sumber datanya API monitoring (port 8610), bukan lagi direktori HRC di server
 * JupyterHub seperti dasbor Streamlit. API sudah menghitung slot 10 menit
 * dengan metode yang sama, sehingga MOAMS tidak perlu akses ke filesystem
 * server lain.
 * - `/hourly/xband/report`: jam terakhir yang sudah selesai. API sengaja
 *   menundanya satu jam, jadi laporan jam 08.00-09.00 WIB terbit sekitar 10.05.
 * - `/daily/xband/report`: rekap sehari penuh untuk tanggal kemarin.
 * Keduanya tanpa parameter tanggal; riwayat terbentuk dari penyimpanan ini.
 */

interface ExternalXbandSite {
  site?: string
  status?: string
  availability_percent?: number
  sla_percent?: number
  received_slot?: number
  expected_slot?: number
  missing_slot?: number
  total_file?: number
  first_data?: string | null
  last_data?: string | null
  missing_interval?: unknown[]
}

interface ExternalXbandReport {
  generated_at?: string
  report_date?: string
  report_mode?: string
  window_start_utc?: string | null
  window_end_utc?: string | null
  xband?: ExternalXbandSite[]
}

const HOUR_MS = 3600 * 1000
const DAY_MS = 24 * HOUR_MS

function fetchReport(path: string) {
  return $fetch<ExternalXbandReport>(`${monitoringApiBase()}${path}`, { signal: AbortSignal.timeout(30000) })
}

const angka = (value: unknown) => {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

const jam = (value: unknown) => {
  const text = String(value ?? '').trim()
  return /^\d{2}:\d{2}(:\d{2})?$/.test(text) ? text : null
}

function toReport(period: 'hour' | 'day', start: Date, source: ExternalXbandReport, item: ExternalXbandSite, fetchedAt: string): XbandReport | null {
  const site = String(item.site || '').trim().toUpperCase()
  if (!site) return null
  const lastTime = jam(item.last_data)
  // Laporan per jam memuat jam berkas terakhir dalam jendela UTC tersebut;
  // tanggalnya diambil dari awal jendela agar menjadi waktu yang utuh.
  const lastDataAt = period === 'hour' && lastTime
    ? new Date(`${start.toISOString().slice(0, 10)}T${lastTime.length === 5 ? `${lastTime}:00` : lastTime}Z`).toISOString()
    : null
  return {
    period,
    site,
    start: start.toISOString(),
    end: new Date(start.getTime() + (period === 'hour' ? HOUR_MS : DAY_MS)).toISOString(),
    reportDate: String(source.report_date || start.toISOString().slice(0, 10)),
    status: String(item.status || 'NOT OK').trim().toUpperCase(),
    availabilityPercent: angka(item.availability_percent),
    slaPercent: angka(item.sla_percent ?? item.availability_percent),
    receivedSlot: angka(item.received_slot),
    expectedSlot: angka(item.expected_slot),
    missingSlot: angka(item.missing_slot),
    totalFile: angka(item.total_file),
    firstTime: jam(item.first_data),
    lastTime,
    lastDataAt,
    missingInterval: Array.isArray(item.missing_interval) ? item.missing_interval : [],
    generatedAt: source.generated_at || null,
    fetchedAt
  }
}

function hourlyReports(source: ExternalXbandReport, fetchedAt: string) {
  const start = source.window_start_utc ? new Date(source.window_start_utc) : null
  if (!start || !Number.isFinite(start.getTime())) throw new Error('Laporan hourly X-Band tidak memuat window_start_utc')
  return (source.xband || []).map(item => toReport('hour', start, source, item, fetchedAt)).filter(Boolean) as XbandReport[]
}

function dailyReports(source: ExternalXbandReport, fetchedAt: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(source.report_date || ''))) return []
  // Arsip HRC X-Band tersusun menurut jam UTC, begitu pula laporan per jam API,
  // sehingga tanggal laporan harian diperlakukan sebagai hari UTC.
  const start = new Date(`${source.report_date}T00:00:00.000Z`)
  return (source.xband || []).map(item => toReport('day', start, source, item, fetchedAt)).filter(Boolean) as XbandReport[]
}

export type { ReportSyncResult as XbandSyncResult } from './report-sync'

export const syncXband = createReportSync<XbandReport>({
  store: xbandStore,
  fetchHourly: async fetchedAt => hourlyReports(await fetchReport('/hourly/xband/report'), fetchedAt),
  fetchDaily: async fetchedAt => dailyReports(await fetchReport('/daily/xband/report'), fetchedAt)
})
