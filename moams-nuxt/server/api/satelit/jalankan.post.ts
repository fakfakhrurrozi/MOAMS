import { createError } from 'h3'
import { adalahKodeProduk, POLA_BULAN, POLA_TANGGAL } from '~~/shared/satelit'
import { requireSuperadmin } from '../../utils/auth'
import { panggilLayanan } from '../../utils/satelit'

const JOB = new Set(['harian', 'bulanan', 'tahunan', 'retensi', 'manifest'])

/** API-15: Superadmin menjalankan ulang pipeline (pola sama dengan xband/sync.post.ts). */
export default defineEventHandler(async (event) => {
  const user = await requireSuperadmin(event)
  const body = await readBody<any>(event).catch(() => ({}))
  const job = String(body?.job || '')
  if (!JOB.has(job)) throw createError({ statusCode: 400, statusMessage: 'Job tidak dikenal' })
  const produk = Array.isArray(body?.produk) ? body.produk : undefined
  if (produk && (!produk.length || !produk.every(adalahKodeProduk))) throw createError({ statusCode: 400, statusMessage: 'Produk tidak dikenal' })
  if (body?.tanggal && (job !== 'harian' || !POLA_TANGGAL.test(body.tanggal))) throw createError({ statusCode: 400, statusMessage: 'Tanggal tidak valid' })
  if (body?.bulan && (job !== 'bulanan' || !POLA_BULAN.test(body.bulan))) throw createError({ statusCode: 400, statusMessage: 'Bulan tidak valid' })

  const hasil = await panggilLayanan(event, '/jalankan', {
    method: 'POST',
    timeout: 10000,
    body: {
      job,
      produk,
      tanggal: body?.tanggal || undefined,
      bulan: body?.bulan || undefined,
      paksa: Boolean(body?.paksa),
      // Pemicu diisi server, tidak bisa diisi klien.
      pemicu: `manual:${user.username}`
    }
  })
  if (hasil.status === 0) throw createError({ statusCode: 502, statusMessage: 'Layanan pemrosesan satelit tidak merespons' })
  if (!hasil.ok) throw createError({ statusCode: hasil.status, statusMessage: hasil.galat || 'Permintaan ditolak layanan' })
  setResponseStatus(event, 202)
  return hasil.data
})
