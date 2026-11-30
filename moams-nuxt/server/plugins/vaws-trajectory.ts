import { syncVawsTrajectory } from '../utils/vaws-sync'

// Mengisi trajectory segera setelah server menyala, sehingga halaman Performance
// langsung punya data tanpa menunggu jadwal sinkronisasi berikutnya. Pada
// penyimpanan kosong ini mengambil seluruh masa simpan; selebihnya hanya data baru.
export default defineNitroPlugin(() => {
  const config = useRuntimeConfig()
  if (String(config.vawsTrajectorySyncOnStart) === 'false') return
  if (!config.esPerformanceUsername || !config.esPerformancePassword) {
    console.warn('[vaws-trajectory] Kredensial Elasticsearch belum diisi, sinkronisasi dilewati.')
    return
  }

  // Ditunda agar tidak memperlambat server yang baru menyala.
  setTimeout(() => {
    syncVawsTrajectory({ trigger: 'start' })
      .then((result) => {
        const summary = `[${result.trigger}] ${result.mode}: ${result.fetched} laporan diperiksa, ${result.inserted} titik baru, ${result.pruned} dihapus (${result.durationMs} ms)`
        if (result.ok) console.info(`[vaws-trajectory] ${summary}`)
        else console.error(`[vaws-trajectory] gagal: ${result.error}`)
      })
      .catch(error => console.error('[vaws-trajectory] gagal:', error))
  }, 5000)
})
