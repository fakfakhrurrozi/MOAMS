import { requireIzin } from '../../utils/auth'
import { readData, writeData } from '../../utils/store'

/**
 * Hapus barang hanya bila belum pernah punya transaksi (mis. salah input).
 * Barang yang sudah bertransaksi diarsipkan saja agar riwayatnya tetap utuh.
 */
export default defineEventHandler(async (event) => {
  await requireIzin(event, 'hapus')
  const id = getRouterParam(event, 'id') || ''
  const data = await readData()
  const part = (data.spareParts || []).find(item => item.id === id)
  if (!part) throw createError({ statusCode: 404, statusMessage: 'Suku cadang tidak ditemukan' })
  if ((data.sparePartLogs || []).some(log => log.sparePartId === id)) {
    throw createError({ statusCode: 409, statusMessage: `${part.code} sudah memiliki riwayat transaksi; arsipkan saja agar riwayatnya tetap tersimpan` })
  }
  data.spareParts = (data.spareParts || []).filter(item => item.id !== id)
  await writeData(data)
  return { ok: true }
})
