import { nilaiSeri } from '../../../shared/radar-monitoring'
import { requireUser } from '../../utils/auth'
import { acuanSeri, bacaHari, periksaRadar, ringkasHari, sedangDiperiksa, tanggalUtc } from '../../utils/radar-monitoring'

/**
 * Monitoring Radar satu hari UTC (bawaan: hari ini).
 * - Tanpa `seri`: ringkasan semua seri (pita 24 jam, ketersediaan berkas dan efektif).
 * - Dengan `seri`: daftar berkas seri itu beserta penilaiannya.
 * Bila hari itu belum pernah diperiksa, pemeriksaan dimulai di latar dan
 * respons berisi `menghitung: true`; halaman memuat ulang beberapa detik kemudian.
 */
export default defineEventHandler(async (event) => {
  await requireUser(event)
  const q = getQuery(event)
  const tanggal = String(q.date || '').trim() || tanggalUtc()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) throw createError({ statusCode: 400, statusMessage: 'Format tanggal harus YYYY-MM-DD' })
  if (tanggal > tanggalUtc() || tanggal < tanggalUtc(-30)) throw createError({ statusCode: 400, statusMessage: 'Tanggal harus dalam 30 hari terakhir' })

  const hasil = await bacaHari(tanggal)
  if (!hasil) {
    if (!sedangDiperiksa(tanggal)) periksaRadar(tanggal).catch(() => {})
    return { tanggal, menghitung: true }
  }
  if (q.seri) {
    const seri = hasil.seri.find(s => s.id === String(q.seri))
    if (!seri) throw createError({ statusCode: 404, statusMessage: 'Seri radar tidak ditemukan' })
    const acuan = (await acuanSeri())[seri.id] ?? null
    return { tanggal, id: seri.id, acuan, berkas: nilaiSeri(seri, acuan) }
  }
  return { ...(await ringkasHari(hasil)), menghitung: sedangDiperiksa(tanggal) }
})
