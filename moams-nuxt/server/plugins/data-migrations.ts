import { runDataMigrations } from '../utils/migrations'

const JEDA_ULANG_MS = 15_000
const BATAS_PERCOBAAN = 40 // ±10 menit

// Menerapkan migrasi data yang belum pernah dijalankan, sebelum jadwal
// sinkronisasi lain sempat menulis ke penyimpanan. Bila database belum siap
// (mis. PostgreSQL dan MOAMS dinyalakan ulang bersamaan oleh pembaruan sistem),
// migrasi dicoba lagi alih-alih ditinggalkan sampai server berikutnya menyala.
export default defineNitroPlugin(() => {
  const coba = (ke: number) => {
    runDataMigrations()
      .then(({ results, backup }) => {
        if (ke > 1) console.info(`[migrasi] berhasil pada percobaan ke-${ke}`)
        if (backup) console.info(`[migrasi] cadangan data sebelum migrasi: ${backup}`)
        for (const { name, report } of results) console.info(`[migrasi] ${name} diterapkan:`, JSON.stringify(report))
      })
      .catch((error) => {
        if (ke < BATAS_PERCOBAAN) {
          console.warn(`[migrasi] percobaan ke-${ke} gagal (${error?.code || error?.message || error}); dicoba lagi ${JEDA_ULANG_MS / 1000} detik lagi`)
          setTimeout(() => coba(ke + 1), JEDA_ULANG_MS)
        } else {
          console.error('[migrasi] gagal, data tidak diubah:', error)
        }
      })
  }
  coba(1)
})
