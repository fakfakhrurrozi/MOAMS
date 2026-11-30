import { requireUser } from '../../utils/auth'
import { inferAttachmentKind, inferAttachmentScope } from '../../utils/attachments'
import { readData } from '../../utils/store'
import { presentAsset, presentCalibration, presentDocument, presentMaintenance, presentOperationalStatusLog } from '../../utils/presenters'
import { loadDriveState } from '../../utils/drive-sync'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  // Status Google Drive dimuat agar tautan dokumen mengarah ke Drive.
  await loadDriveState()
  const data = await readData()
  const id = getRouterParam(event, 'id') || ''
  const asset = data.assets.find((item) => item.id === id)
  if (!asset) throw createError({ statusCode: 404, statusMessage: 'Asset tidak ditemukan' })

  return {
    asset: presentAsset(asset, data),
    maintenance: data.maintenance.filter((item) => item.assetId === asset.id).map((item) => presentMaintenance(item, data)),
    calibration: data.calibration.filter((item) => item.assetId === asset.id).map((item) => presentCalibration(item, data)),
    documents: data.documents
      .filter((item) => item.assetId === asset.id && inferAttachmentScope(item) === 'GENERAL')
      .map((item) => presentDocument(item, data)),
    photos: data.documents
      .filter((item) => item.assetId === asset.id && inferAttachmentScope(item) === 'MAINTENANCE' && inferAttachmentKind(item) === 'PHOTO')
      .map((item) => presentDocument(item, data)),
    operationalStatusLogs: (data.operationalStatusLogs || [])
      .filter(item => item.assetId === asset.id)
      .sort((a, b) => b.startedOn.localeCompare(a.startedOn))
      .map(item => presentOperationalStatusLog(item, data))
  }
})
