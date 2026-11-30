/**
 * Alert sistem monitoring: dipakai server (evaluasi) dan peramban (pop-up,
 * suara). Setiap sumber data diperiksa tiga hal: sinkronisasinya gagal, data
 * barunya berhenti masuk, atau laporannya masuk tetapi seluruh stasiun kosong.
 */

export type AlertSeverity = 'critical' | 'warning'

export interface SystemAlert {
  /** Kunci stabil per masalah, misalnya "xband:sync". */
  id: string
  source: string
  severity: AlertSeverity
  title: string
  message: string
  /** Sejak kapan masalah terjadi (ISO), bila diketahui. */
  since: string | null
  /** Langkah pengecekan agar masalah cepat diperbaiki. */
  checks: string[]
}

export interface SourceHealth {
  source: string
  label: string
  ok: boolean
  /** Data terakhir yang masuk (ISO). */
  lastDataAt: string | null
  /** Sinkronisasi terakhir yang berhasil (ISO). */
  lastSuccessAt: string | null
  note: string
}

export interface SystemAlertsResponse {
  checkedAt: string
  alerts: SystemAlert[]
  sources: SourceHealth[]
}

const MENIT = 60 * 1000
const JAM = 60 * MENIT

/** Ambang waktu; disesuaikan dengan jadwal sinkronisasi di nuxt.config.ts. */
export const ALERT_THRESHOLDS = {
  /** X-Band dan AWS Maritim disinkronkan tiap 10 menit: 3 putaran gagal berturut-turut. */
  hourlySyncMs: 35 * MENIT,
  /** Laporan per jam terbit ~5 menit setelah jam berakhir; >3 jam berarti berhenti terbit. */
  hourlyReportMs: 3 * JAM,
  /** Trajectory VAWS disinkronkan tiap 5 menit: 3-4 putaran gagal. */
  vawsSyncMs: 20 * MENIT,
  /** Sumber VAWS tertinggal ~10 menit; 2 jam tanpa laporan kapal baru berarti berhenti. */
  vawsDataMs: 2 * JAM,
  /** MAWS mengirim tiap 10 menit; 2 jam tanpa data dari stasiun mana pun berarti berhenti. */
  mawsDataMs: 2 * JAM,
  /** Laporan harian ditarik pukul 12.00 WIB; diberi waktu sampai 13.00 WIB. */
  dailyGraceHourWib: 13,
  /** Snapshot harian lebih dari 30 jam selalu dianggap terlambat. */
  dailyMaxAgeMs: 30 * JAM
} as const

/** Interval peramban memeriksa alert. */
export const ALERT_POLL_MS = 60 * 1000
/** Setelah ditandai sudah dilihat, alert yang masih aktif diingatkan lagi setelah selang ini. */
export const ALERT_REMIND_MS = 60 * MENIT
/** Selama pop-up terbuka dan belum ditandai, suara alarm diulang dengan selang ini. */
export const ALERT_SOUND_REPEAT_MS = 30 * 1000
