// Hapus aset (khusus Superadmin dan Admin). Wajib menyertakan ?konfirmasi=<kode aset>.
// Jumlah catatan yang ikut terhapus dapat dilihat dulu lewat GET /api/assets/[id]/dampak-hapus.
import { getQuery } from 'h3'
import { requireIzin } from '../../utils/auth'
import { hapusAset } from '../../utils/hapus-aset'
import { readData } from '../../utils/store'

export default defineEventHandler(async (event) => {
  const user = await requireIzin(event, 'hapus')
  const id = getRouterParam(event, 'id') || ''
  const aset = (await readData()).assets.find(a => a.id === id)
  if (!aset) throw createError({ statusCode: 404, statusMessage: 'Aset tidak ditemukan' })
  if (String(getQuery(event).konfirmasi || '').trim() !== aset.code) {
    throw createError({ statusCode: 400, statusMessage: `Ketik kode aset ${aset.code} untuk mengonfirmasi penghapusan` })
  }
  return hapusAset(event, id, user.username)
})
