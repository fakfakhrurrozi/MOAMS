import { requireUser } from '../../utils/auth'
import { readData } from '../../utils/store'
import { presentMaintenance } from '../../utils/presenters'
import { loadDriveState } from '../../utils/drive-sync'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  // Status Google Drive dimuat agar tautan dokumen mengarah ke Drive.
  await loadDriveState()
  const data = await readData()
  const id = getRouterParam(event, 'id') || ''
  const item = data.maintenance.find((log) => log.id === id)
  if (!item) throw createError({ statusCode: 404, statusMessage: 'Maintenance tidak ditemukan' })
  return presentMaintenance(item, data)
})
