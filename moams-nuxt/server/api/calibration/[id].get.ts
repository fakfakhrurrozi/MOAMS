import { requireUser } from '../../utils/auth'
import { readData } from '../../utils/store'
import { presentCalibration } from '../../utils/presenters'
import { loadDriveState } from '../../utils/drive-sync'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  // Status Google Drive dimuat agar tautan dokumen mengarah ke Drive.
  await loadDriveState()
  const data = await readData()
  const id = getRouterParam(event, 'id') || ''
  const item = data.calibration.find((log) => log.id === id)
  if (!item) throw createError({ statusCode: 404, statusMessage: 'Kalibrasi tidak ditemukan' })
  return presentCalibration(item, data)
})
