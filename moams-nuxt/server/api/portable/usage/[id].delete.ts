import { requireIzin } from '../../../utils/auth'
import { readData, writeData } from '../../../utils/store'

export default defineEventHandler(async (event) => {
  await requireIzin(event, 'hapus')
  const id = getRouterParam(event, 'id') || ''
  const data = await readData()
  if (!(data.portableUsage || []).some(item => item.id === id)) {
    throw createError({ statusCode: 404, statusMessage: 'Penggunaan tidak ditemukan' })
  }
  data.portableUsage = (data.portableUsage || []).filter(item => item.id !== id)
  await writeData(data)
  return { ok: true }
})
