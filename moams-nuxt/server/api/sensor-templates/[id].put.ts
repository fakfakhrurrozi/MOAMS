import { readBody } from 'h3'
import { requireSuperadmin } from '../../utils/auth'
import { presentSensorTemplate, validateSensorTemplatePayload } from '../../utils/sensor-templates'
import { readData, writeData } from '../../utils/store'

export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  const id = getRouterParam(event, 'id') || ''
  const body = await readBody(event)
  const data = await readData()
  const index = (data.sensorTemplates || []).findIndex(item => item.id === id)
  if (index === -1) throw createError({ statusCode: 404, statusMessage: 'Katalog sensor tidak ditemukan' })
  const lama = data.sensorTemplates![index]!
  // Hanya mengubah status aktif (tombol aktif/nonaktif) tanpa memvalidasi ulang isian.
  const hanyaStatus = body && Object.keys(body).length === 1 && 'active' in body
  const diperbarui = hanyaStatus
    ? { ...lama, active: body.active !== false, updatedAt: new Date().toISOString() }
    : { ...lama, ...validateSensorTemplatePayload(data, body), updatedAt: new Date().toISOString() }
  data.sensorTemplates![index] = diperbarui
  await writeData(data)
  return presentSensorTemplate(diperbarui, data)
})
