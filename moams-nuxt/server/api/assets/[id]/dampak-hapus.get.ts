import { requireIzin } from '../../../utils/auth'
import { dampakHapusAset } from '../../../utils/hapus-aset'
import { readData } from '../../../utils/store'

export default defineEventHandler(async (event) => {
  await requireIzin(event, 'hapus')
  const data = await readData()
  const id = getRouterParam(event, 'id') || ''
  const aset = data.assets.find(a => a.id === id)
  if (!aset) throw createError({ statusCode: 404, statusMessage: 'Aset tidak ditemukan' })
  const { idMnt, idKal, dokumenTerkait, ...ringkas } = dampakHapusAset(data, id)
  return { code: aset.code, name: aset.name, ...ringkas }
})
