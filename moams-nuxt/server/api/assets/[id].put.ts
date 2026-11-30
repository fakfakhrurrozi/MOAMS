import { readBody } from 'h3'
import { requireIzin } from '../../utils/auth'
import { readData, stripPresentedAssetFields, writeData } from '../../utils/store'
import { assetExtras, resolveAssetCode, validateAsset } from '../../utils/asset-validation'
import type { Asset } from '../../utils/types'
import { movePksNoteLinks } from '../../utils/pks-links'
import { normalizeSensors, sensorQuantities, validateSensors } from '../../utils/sensors'

export default defineEventHandler(async (event) => {
  const user = await requireIzin(event, 'aset.ubah')

  const data = await readData()
  const id = getRouterParam(event, 'id') || ''
  const index = data.assets.findIndex((asset) => asset.id === id)
  if (index === -1) throw createError({ statusCode: 404, statusMessage: 'Asset tidak ditemukan' })

  const previous = data.assets[index]!
  const body = await readBody<Partial<Asset>>(event)
  const sensors = normalizeSensors(body.sensors ?? previous.sensors, body.measuredQuantities ?? previous.measuredQuantities, previous.id)
  const asset: Asset = {
    ...previous,
    ...body,
    // id ditentukan alamat URL, bukan isi formulir.
    id: previous.id,
    latitude: Number(body.latitude ?? previous.latitude),
    longitude: Number(body.longitude ?? previous.longitude),
    elevationMeters: Number(body.elevationMeters ?? previous.elevationMeters ?? 0),
    sensors,
    measuredQuantities: sensorQuantities(sensors),
    communicationMethods: [...new Set(body.communicationMethods ?? previous.communicationMethods ?? [])],
    updatedAt: new Date().toISOString()
  }
  validateSensors(sensors, data.catalogs)
  asset.issueFollowUp = body.issueFollowUp?.trim() ?? previous.issueFollowUp ?? ''
  if (body.issueFollowUp !== undefined && asset.issueFollowUp !== (previous.issueFollowUp || '')) {
    asset.issueFollowUpBy = user.name
    asset.issueFollowUpUpdatedAt = new Date().toISOString()
  }
  asset.code = resolveAssetCode(data.assets, body.code ?? previous.code, previous.id)
  Object.assign(asset, assetExtras(body, previous))
  // Field lama yang sudah digabung ke Kode Aset tidak boleh hidup lagi dari isian formulir.
  delete asset.previousCode
  delete asset.bmkgId
  asset.inventoryNumber = String(body.inventoryNumber ?? previous.inventoryNumber ?? '').trim() || '-'
  asset.serialNumber = String(asset.serialNumber || '').trim() || '-'
  // Posisi terakhir VAWS diisi sinkronisasi, bukan formulir; nilai dari formulir bisa sudah usang.
  asset.lastKnownPosition = previous.lastKnownPosition
  stripPresentedAssetFields(asset)
  validateAsset(asset, data.catalogs)
  data.assets[index] = asset
  movePksNoteLinks(asset, data)
  await writeData(data)
  return data.assets[index]
})
