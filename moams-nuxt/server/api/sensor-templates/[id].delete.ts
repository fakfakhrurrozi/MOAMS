import { requireSuperadmin } from '../../utils/auth'
import { readData, writeData } from '../../utils/store'

/** Menghapus katalog tidak mengubah sensor aset yang dulu diisi dari katalog ini. */
export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  const id = getRouterParam(event, 'id') || ''
  const data = await readData()
  const sebelum = (data.sensorTemplates || []).length
  data.sensorTemplates = (data.sensorTemplates || []).filter(item => item.id !== id)
  if (data.sensorTemplates.length === sebelum) throw createError({ statusCode: 404, statusMessage: 'Katalog sensor tidak ditemukan' })
  await writeData(data)
  return { deleted: true }
})
