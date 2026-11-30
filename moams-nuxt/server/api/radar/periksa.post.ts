import { requireUser } from '../../utils/auth'
import { periksaRadar, ringkasHari, tanggalUtc } from '../../utils/radar-monitoring'

/** Memeriksa ulang satu hari UTC sekarang juga (berkas yang sudah diperiksa tidak dibuka lagi). */
export default defineEventHandler(async (event) => {
  await requireUser(event)
  const tanggal = String(getQuery(event).date || '').trim() || tanggalUtc()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal) || tanggal > tanggalUtc() || tanggal < tanggalUtc(-30)) {
    throw createError({ statusCode: 400, statusMessage: 'Tanggal harus YYYY-MM-DD dalam 30 hari terakhir' })
  }
  return { ...(await ringkasHari(await periksaRadar(tanggal))), menghitung: false }
})
