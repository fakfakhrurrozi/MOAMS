import { requireUser } from '../../utils/auth'

/**
 * Ketersediaan data HF Radar (Array dan Monopoles) satu hari UTC, dihitung
 * layanan analisis dari jumlah berkas di server SFTP radar (port skrip
 * hf_radar_array.pyw dan hf_radar_monopoles.pyw). Tanpa `date`: kemarin.
 * Tidak disimpan; dihitung ulang setiap kali halaman dibuka.
 */
export default defineEventHandler(async (event): Promise<any> => {
  await requireUser(event)
  const date = String(getQuery(event).date || '').trim()
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw createError({ statusCode: 400, statusMessage: 'Format tanggal harus YYYY-MM-DD' })
  try {
    return await $fetch<any>(`${String(useRuntimeConfig().insidenServiceUrl).replace(/\/$/, '')}/hfradar/ketersediaan`, {
      query: date ? { tanggal: date } : {},
      signal: AbortSignal.timeout(180_000)
    })
  } catch (error: any) {
    const kode = Number(error?.statusCode || 0)
    if (kode === 503) throw createError({ statusCode: 503, statusMessage: 'Kredensial HF Radar belum diisi pada layanan analisis.' })
    if (kode === 400) throw createError({ statusCode: 400, statusMessage: 'Format tanggal harus YYYY-MM-DD' })
    if (!kode) throw createError({ statusCode: 503, statusMessage: 'Layanan analisis tidak dapat dihubungi.' })
    throw createError({ statusCode: 502, statusMessage: 'Perhitungan ketersediaan HF Radar gagal.' })
  }
})
