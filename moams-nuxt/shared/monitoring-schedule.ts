import { WIB_OFFSET_MS } from './monitoring-window'

/** Jam (WIB) mulai menarik laporan harian; laporan H-1 terbit pagi hari. */
export const DAILY_SYNC_HOUR_WIB = 12

/**
 * Apakah snapshot harian perlu ditarik sekarang. Tugas terjadwal berjalan tiap
 * jam dari pukul 12.00 WIB; tarikan dilewati bila hari ini sudah berhasil
 * menarik pada atau setelah pukul 12.00. Bila tarikan pukul 12.00 gagal (API
 * tidak merespons), jam berikutnya mencoba lagi, bukan menunggu esok hari.
 */
export function dailySyncDue(syncedAt: string | null | undefined, now = Date.now()) {
  const wibNow = new Date(now + WIB_OFFSET_MS)
  if (wibNow.getUTCHours() < DAILY_SYNC_HOUR_WIB) return false
  if (!syncedAt) return true
  const synced = Date.parse(syncedAt)
  if (!Number.isFinite(synced)) return true
  const wibSynced = new Date(synced + WIB_OFFSET_MS)
  const sameDay = wibSynced.toISOString().slice(0, 10) === wibNow.toISOString().slice(0, 10)
  return !(sameDay && wibSynced.getUTCHours() >= DAILY_SYNC_HOUR_WIB)
}
