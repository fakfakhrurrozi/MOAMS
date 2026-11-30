import { getQuery } from 'h3'
import { requireUser } from '../../utils/auth'
import { readData } from '../../utils/store'
import { presentMaintenance } from '../../utils/presenters'
import { loadDriveState } from '../../utils/drive-sync'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const query = getQuery(event)
  // Status Google Drive dimuat agar tautan dokumen mengarah ke Drive.
  await loadDriveState()
  const data = await readData()
  let items = data.maintenance
  if (query.assetId) items = items.filter((item) => item.assetId === query.assetId)
  if (query.type) items = items.filter((item) => item.maintenanceType === query.type)
  return items
    .sort((a, b) => b.maintenanceDate.localeCompare(a.maintenanceDate))
    .map((item) => presentMaintenance(item, data))
})
