import { ringkasLokasi, type StatusLokasi } from '../../../shared/radar-ringkasan'
import { requireUser } from '../../utils/auth'
import { bacaHari, ringkasHari, tanggalUtc } from '../../utils/radar-monitoring'

/**
 * Riwayat singkat Monitoring Radar: ketersediaan efektif dan status setiap lokasi
 * selama N hari (bawaan 7) sampai tanggal `sampai`. Hanya membaca hasil pemeriksaan
 * yang sudah tersimpan; hari yang belum pernah diperiksa dikembalikan kosong
 * (tidak memicu pemeriksaan baru, supaya tidak membebani server radar).
 */
interface SelRiwayat { tanggal: string, persen: number | null, status: StatusLokasi | null }
const cache = new Map<string, { lokasi: Record<string, { persen: number | null, status: StatusLokasi }>, info: Record<string, { radar: string, lokasi: string, jaringan: string }> }>()

async function ringkasTanggal(tanggal: string) {
  const simpan = cache.get(tanggal)
  if (simpan) return simpan
  const hasil = await bacaHari(tanggal)
  if (!hasil) return null
  const ringkas = await ringkasHari(hasil)
  const isi = { lokasi: {} as Record<string, { persen: number | null, status: StatusLokasi }>, info: {} as Record<string, { radar: string, lokasi: string, jaringan: string }> }
  for (const l of ringkasLokasi(ringkas.seri)) {
    isi.lokasi[l.kunci] = { persen: l.rataEfektif, status: l.status }
    isi.info[l.kunci] = { radar: l.radar, lokasi: l.lokasi, jaringan: l.jaringan }
  }
  // Hari yang sudah lewat tidak berubah lagi: simpan di memori. Hari ini selalu dibaca ulang.
  if (tanggal < tanggalUtc() && hasil.selesai) {
    if (cache.size > 60) cache.delete(cache.keys().next().value!)
    cache.set(tanggal, isi)
  }
  return isi
}

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const q = getQuery(event)
  const sampai = String(q.sampai || '').trim() || tanggalUtc()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sampai)) throw createError({ statusCode: 400, statusMessage: 'Format tanggal harus YYYY-MM-DD' })
  const hari = Math.min(14, Math.max(3, Number(q.hari) || 7))
  const akhir = Date.parse(`${sampai}T00:00:00Z`)
  const tanggal = Array.from({ length: hari }, (_, i) => new Date(akhir - (hari - 1 - i) * 86400_000).toISOString().slice(0, 10))
  const perHari = await Promise.all(tanggal.map(t => ringkasTanggal(t).catch(() => null)))

  const info: Record<string, { radar: string, lokasi: string, jaringan: string }> = {}
  for (const h of perHari) if (h) Object.assign(info, h.info)
  const lokasi = Object.entries(info).map(([kunci, i]) => ({
    kunci, ...i,
    hari: tanggal.map((t, k): SelRiwayat => ({ tanggal: t, persen: perHari[k]?.lokasi[kunci]?.persen ?? null, status: perHari[k]?.lokasi[kunci]?.status ?? null }))
  }))
  return { sampai, tanggal, tersedia: perHari.map(h => !!h), lokasi }
})
