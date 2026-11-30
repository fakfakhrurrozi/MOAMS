import { getQuery } from 'h3'
import { requireUser } from '../../utils/auth'
import { calibrationStatus, readData } from '../../utils/store'
import { presentCalibration } from '../../utils/presenters'
import { loadDriveState } from '../../utils/drive-sync'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const query = getQuery(event)
  // Status Google Drive dimuat agar tautan dokumen mengarah ke Drive.
  await loadDriveState()
  const data = await readData()
  let items = data.calibration
  if (query.assetId) items = items.filter((item) => item.assetId === query.assetId)
  if (query.status) items = items.filter((item) => calibrationStatus(item).status === query.status)
  return items
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
    .map((item) => presentCalibration(item, data))
})
