import { databasePool, databaseUrl, readData } from '../utils/store'

const INTERVAL_MS = 60_000
const BATAS_MACET = 3 // 3 menit berturut-turut

/**
 * Pengawas produksi (hanya bila memakai PostgreSQL). Setiap menit dicek dua hal:
 * database menjawab `SELECT 1`, dan MOAMS dapat membaca datanya (readData).
 * Bila database sehat tetapi pembacaan MOAMS tetap gagal selama BATAS_MACET kali
 * berturut-turut, berarti aplikasi tersangkut pada keadaan rusak (seperti
 * 13 November 2026: koneksi gagal saat menyala dan tidak pernah dicoba ulang).
 * Proses lalu keluar agar systemd (Restart=always) menyalakannya kembali.
 * Bila databasenya sendiri yang mati, proses tidak dihentikan: menyalakan ulang
 * tidak menolong, dan MOAMS akan pulih sendiri begitu database kembali.
 */
export default defineNitroPlugin(() => {
  if (!databaseUrl() || process.env.NODE_ENV !== 'production') return
  let macet = 0
  const timer = setInterval(async () => {
    try {
      await databasePool().query('SELECT 1')
    } catch {
      macet = 0
      return
    }
    try {
      await readData()
      if (macet) console.info('[pengawas] pembacaan data pulih kembali')
      macet = 0
    } catch (error: any) {
      macet += 1
      console.error(`[pengawas] database sehat tetapi data gagal dibaca (${macet}/${BATAS_MACET}): ${error?.message || error}`)
      if (macet >= BATAS_MACET) {
        console.error('[pengawas] MOAMS tersangkut; proses dihentikan agar dinyalakan ulang oleh systemd')
        process.exit(1)
      }
    }
  }, INTERVAL_MS)
  timer.unref()
})
