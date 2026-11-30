import { createReportStore, type ReportPeriod, type ReportSyncState } from './report-store'

/**
 * Penyimpanan laporan X-Band dari API monitoring hourly (30 hari).
 * Susunannya dipakai bersama dengan AWS Maritim; lihat report-store.ts.
 */

export type XbandPeriod = ReportPeriod
export type XbandSyncState = ReportSyncState

export interface XbandReport {
  period: XbandPeriod
  site: string
  /** Awal periode (ISO UTC). Untuk laporan harian: tanggal laporan pukul 00.00 UTC. */
  start: string
  end: string
  reportDate: string
  status: string
  availabilityPercent: number
  slaPercent: number
  receivedSlot: number
  expectedSlot: number
  missingSlot: number
  totalFile: number
  /** Jam berkas pertama dan terakhir apa adanya dari API (HH:MM:SS UTC). */
  firstTime: string | null
  lastTime: string | null
  /** Waktu berkas terakhir lengkap (ISO). Hanya untuk laporan per jam. */
  lastDataAt: string | null
  missingInterval: unknown[]
  generatedAt: string | null
  fetchedAt: string
}

export const xbandStore = createReportStore<XbandReport>({
  table: 'xband_reports',
  dirConfigKey: 'xbandDir',
  defaultDir: './server/data/xband',
  // Versi awal menyimpan seluruh laporan dalam satu berkas.
  legacyFile: 'reports.json'
})

export const xbandBackend = xbandStore.backend
export const upsertXbandReports = xbandStore.upsert
export const queryXbandReports = xbandStore.query
export const pruneXbandReports = xbandStore.prune
export const oldestXbandHour = xbandStore.oldestHour
export const readXbandState = xbandStore.readState
export const writeXbandState = xbandStore.writeState
