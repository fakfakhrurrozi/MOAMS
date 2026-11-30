import { backdateStart } from '../../shared/monitoring-window'
import type { createReportStore, StoredReport } from './report-store'

export interface ReportSyncResult {
  ok: boolean
  trigger: string
  hourStart: string | null
  dailyDate: string | null
  stored: number
  inserted: number
  pruned: number
  durationMs: number
  error?: string
}

/**
 * Satu putaran sinkronisasi laporan per jam dan harian dari API monitoring,
 * dipakai X-Band dan AWS Maritim. Laporan per jam wajib berhasil karena menjadi
 * dasar status terkini; laporan harian yang gagal hanya dicatat. Laporan yang
 * lebih tua dari 30 hari dihapus di setiap putaran.
 */
export function createReportSync<T extends StoredReport & { reportDate: string }>(options: {
  store: ReturnType<typeof createReportStore<T>>
  fetchHourly: (fetchedAt: string) => Promise<T[]>
  fetchDaily: (fetchedAt: string) => Promise<T[]>
}) {
  let running: Promise<ReportSyncResult> | undefined

  async function run(trigger: string): Promise<ReportSyncResult> {
    const startedAt = Date.now()
    const fetchedAt = new Date().toISOString()
    const state = await options.store.readState()
    state.lastRunAt = fetchedAt
    state.lastTrigger = trigger

    try {
      const [hourly, daily] = await Promise.allSettled([options.fetchHourly(fetchedAt), options.fetchDaily(fetchedAt)])
      if (hourly.status === 'rejected') throw hourly.reason

      const hours = hourly.value
      const days = daily.status === 'fulfilled' ? daily.value : []
      const inserted = await options.store.upsert([...hours, ...days])
      const pruned = await options.store.prune(new Date(backdateStart()))

      state.lastSuccessAt = fetchedAt
      state.lastError = daily.status === 'rejected' ? `Laporan harian gagal: ${daily.reason?.message || daily.reason}` : null
      state.lastHourStart = hours[0]?.start || state.lastHourStart
      state.lastDailyDate = days[0]?.reportDate || state.lastDailyDate
      state.lastDurationMs = Date.now() - startedAt
      await options.store.writeState(state)
      return {
        ok: true,
        trigger,
        hourStart: state.lastHourStart,
        dailyDate: state.lastDailyDate,
        stored: hours.length + days.length,
        inserted,
        pruned,
        durationMs: state.lastDurationMs
      }
    } catch (error: any) {
      state.lastError = error?.message || String(error)
      state.lastDurationMs = Date.now() - startedAt
      await options.store.writeState(state).catch(() => undefined)
      return {
        ok: false,
        trigger,
        hourStart: state.lastHourStart,
        dailyDate: state.lastDailyDate,
        stored: 0,
        inserted: 0,
        pruned: 0,
        durationMs: state.lastDurationMs,
        error: state.lastError || 'Tidak diketahui'
      }
    }
  }

  /** Panggilan yang tumpang tindih memakai putaran yang sama. */
  return function sync({ trigger }: { trigger: 'start' | 'jadwal' | 'manual' }) {
    running ||= run(trigger).finally(() => { running = undefined })
    return running
  }
}

export function monitoringApiBase() {
  return String(useRuntimeConfig().monitoringApiUrl).replace(/\/$/, '')
}
