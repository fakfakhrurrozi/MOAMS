import { AWS_API_FIELDS, AWS_QC_PARAMETERS, type AwsQcParameter } from '../../shared/aws-maritim'
import { createReportStore } from './report-store'
import { createReportSync, monitoringApiBase } from './report-sync'

/**
 * Monitoring AWS Maritim (non MMS) dari API monitoring (AWS Center).
 * - `/hourly/aws-center/report`: jam terakhir yang sudah selesai (ditunda satu jam).
 * - `/daily/aws-center/report`: rekap sehari untuk tanggal kemarin.
 * API tidak menerima parameter tanggal, jadi setiap laporan disimpan 30 hari
 * agar halaman dapat menampilkan 24 jam terakhir dan menelusuri tanggal lampau.
 */

export interface AwsWeather {
  windDirection: number | null
  windDirectionStatus: string | null
  windMax: number | null
  tMean: number | null
  tMin: number | null
  tMax: number | null
  rhMean: number | null
  rhMin: number | null
  rhMax: number | null
  pMean: number | null
  pMin: number | null
  pMax: number | null
  rain: number | null
  rainStatus: string | null
  radiation: number | null
  wtMean: number | null
  wtMin: number | null
  wtMax: number | null
  wlMean: number | null
  wlMin: number | null
  wlMax: number | null
}

export interface AwsReport {
  period: 'hour' | 'day'
  /** Nama stasiun di API, misalnya "AWS Tanjung Priok". */
  site: string
  stationId: string | null
  start: string
  end: string
  reportDate: string
  status: string
  slaPercent: number
  totalData: number
  performanceScore: number | null
  performanceLevel: string | null
  qcScore: number | null
  sensorStatus: string | null
  sensorHealth: string | null
  issueSummary: string | null
  criticalSensors: number
  warningSensors: number
  /** Flag QC per parameter. */
  qc: Record<AwsQcParameter, number | null>
  /** Skor QC 0-100 per parameter. */
  qcScores: Record<AwsQcParameter, number | null>
  /** Kondisi sensor per parameter ("OK", "PROBABLY NOT OK", ...). */
  conditions: Record<AwsQcParameter, string | null>
  weather: AwsWeather
  generatedAt: string | null
  fetchedAt: string
}

export const awsMaritimStore = createReportStore<AwsReport>({
  table: 'aws_maritim_reports',
  dirConfigKey: 'awsMaritimDir',
  defaultDir: './server/data/aws-maritim'
})

const HOUR_MS = 3600 * 1000
const DAY_MS = 24 * HOUR_MS

const angka = (value: unknown) => {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}
const teks = (value: unknown) => {
  const text = String(value ?? '').trim()
  return text || null
}

function toReport(period: 'hour' | 'day', start: Date, source: any, item: any, fetchedAt: string): AwsReport | null {
  const site = String(item['Nama AWS'] || '').trim()
  if (!site) return null
  const detail = item.debug_performance?.qc_detail || {}
  const qc = {} as Record<AwsQcParameter, number | null>
  const qcScores = {} as Record<AwsQcParameter, number | null>
  const conditions = {} as Record<AwsQcParameter, string | null>
  for (const param of AWS_QC_PARAMETERS) {
    const fields = AWS_API_FIELDS[param]
    qc[param] = angka(item[fields.qc])
    qcScores[param] = angka(detail[fields.detail]?.score)
    conditions[param] = teks(item[fields.kondisi])
  }
  return {
    period,
    site,
    stationId: teks(item['ID AWS']),
    start: start.toISOString(),
    end: new Date(start.getTime() + (period === 'hour' ? HOUR_MS : DAY_MS)).toISOString(),
    reportDate: String(item.Tanggal || source.report_date || start.toISOString().slice(0, 10)),
    status: String(item.status_final || item.status || 'NOT OK').trim().toUpperCase(),
    slaPercent: angka(item.sla_percent ?? item['SLA (%)']) ?? 0,
    totalData: angka(item['Total Data']) ?? 0,
    performanceScore: angka(item.performance_score),
    performanceLevel: teks(item.performance_level),
    qcScore: angka(item.qc_score),
    sensorStatus: teks(item['Status Sensor']),
    sensorHealth: teks(item.sensor_health_status),
    issueSummary: teks(item.issue_summary),
    criticalSensors: angka(item.total_critical_sensor) ?? 0,
    warningSensors: angka(item.total_warning_sensor) ?? 0,
    qc,
    qcScores,
    conditions,
    weather: {
      windDirection: angka(item['Arah Angin']),
      windDirectionStatus: teks(item['Status Arah']),
      windMax: angka(item['Kecepatan Angin Max (m/s)']),
      tMean: angka(item.Tmean),
      tMin: angka(item.Tmin),
      tMax: angka(item.Tmax),
      rhMean: angka(item.RHmean),
      rhMin: angka(item.RHmin),
      rhMax: angka(item.RHmax),
      pMean: angka(item.Pmean),
      pMin: angka(item.Pmin),
      pMax: angka(item.Pmax),
      rain: angka(item['Curah Hujan']),
      rainStatus: teks(item['Status Hujan']),
      radiation: angka(item['Radiasi Matahari']),
      wtMean: angka(item.WTmean),
      wtMin: angka(item.WTmin),
      wtMax: angka(item.WTmax),
      wlMean: angka(item.WLmean),
      wlMin: angka(item.WLmin),
      wlMax: angka(item.WLmax)
    },
    generatedAt: teks(source.generated_at),
    fetchedAt
  }
}

function fetchReport(path: string) {
  return $fetch<any>(`${monitoringApiBase()}${path}`, { signal: AbortSignal.timeout(45000) })
}

export const syncAwsMaritim = createReportSync<AwsReport>({
  store: awsMaritimStore,
  async fetchHourly(fetchedAt) {
    const source = await fetchReport('/hourly/aws-center/report')
    const start = source?.window_start_utc ? new Date(source.window_start_utc) : null
    if (!start || !Number.isFinite(start.getTime())) throw new Error('Laporan hourly AWS Maritim tidak memuat window_start_utc')
    return (source.results || []).map((item: any) => toReport('hour', start, source, item, fetchedAt)).filter(Boolean) as AwsReport[]
  },
  async fetchDaily(fetchedAt) {
    const source = await fetchReport('/daily/aws-center/report')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(source?.report_date || ''))) return []
    // Laporan harian hanya dipakai sebagai satu titik per tanggal pada tren 30 hari.
    const start = new Date(`${source.report_date}T00:00:00.000Z`)
    return (source.results || []).map((item: any) => toReport('day', start, source, item, fetchedAt)).filter(Boolean) as AwsReport[]
  }
})
