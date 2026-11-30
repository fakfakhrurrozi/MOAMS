import { readBody } from 'h3'
import { requireIzin } from '../../utils/auth'
import { readData, writeData } from '../../utils/store'
import { movePksNoteLinks } from '../../utils/pks-links'
import { assetExtras, resolveAssetCode, validateAsset } from '../../utils/asset-validation'
import type { Asset } from '../../utils/types'
import { nextPortableCode } from '../../utils/portable'
import { normalizeSensors, sensorQuantities, validateSensors } from '../../utils/sensors'

export default defineEventHandler(async (event) => {
  const user = await requireIzin(event, 'aset.ubah')

  const body = await readBody<Partial<Asset>>(event)
  const data = await readData()
  const now = new Date().toISOString()
  const id = crypto.randomUUID()
  const sensors = normalizeSensors(body.sensors, body.measuredQuantities || [], id)
  const asset: Asset = {
    id,
    code: resolveAssetCode(data.assets, body.code?.trim() || (body.portable ? nextPortableCode(data.assets) : undefined)),
    name: body.name || 'Aset Baru',
    assetType: body.assetType || '',
    category: body.category || 'MAWS',
    vendor: body.vendor || '',
    model: body.model || '',
    serialNumber: body.serialNumber?.trim() || '-',
    inventoryNumber: body.inventoryNumber?.trim() || '-',
    procurementYear: body.procurementYear,
    installationDate: body.installationDate,
    status: body.status || 'ACTIVE',
    province: body.province || '',
    regency: body.regency || '',
    latitude: Number(body.latitude || 0),
    longitude: Number(body.longitude || 0),
    notes: body.notes || '',
    description: body.description || '',
    manufacturerCountry: body.manufacturerCountry || '',
    manufacturerWebsite: body.manufacturerWebsite || '',
    ownershipUnit: body.ownershipUnit || 'PUSMETMAR',
    networkOperatingAuthority: body.networkOperatingAuthority || '',
    networkType: body.networkType || 'MARINE_METEOROLOGICAL',
    networkPurpose: body.networkPurpose || '',
    condition: body.condition || 'GOOD',
    criticality: body.criticality || 'IMPORTANT',
    operatingEnvironment: body.operatingEnvironment || 'COASTAL',
    siteName: body.siteName || '',
    elevationMeters: Number(body.elevationMeters || 0),
    stationAdministrativeInfo: body.stationAdministrativeInfo || '',
    surroundingsDescription: body.surroundingsDescription || '',
    obstaclesDescription: body.obstaclesDescription || '',
    instrumentLayout: body.instrumentLayout || '',
    cablingDescription: body.cablingDescription || '',
    climatologicalDescription: body.climatologicalDescription || '',
    sensors,
    measuredQuantities: sensorQuantities(sensors),
    samplingIntervalSeconds: Number(body.samplingIntervalSeconds || 60),
    transmissionIntervalMinutes: Number(body.transmissionIntervalMinutes || 10),
    powerSource: body.powerSource || 'GRID_SOLAR',
    communicationMethods: [...new Set(body.communicationMethods || [])],
    telemetryProvider: body.telemetryProvider || 'BMKG_NETWORK',
    ipRating: body.ipRating || 'IP66',
    firmwareVersion: body.firmwareVersion || '',
    calibrationIntervalMonths: Number(body.calibrationIntervalMonths || 12),
    technicalContactName: body.technicalContactName || '',
    technicalContactEmail: body.technicalContactEmail || '',
    technicalContactPhone: body.technicalContactPhone || '',
    custodianName: body.custodianName || '',
    custodianEmail: body.custodianEmail || '',
    monitoringSystem: body.monitoringSystem || '',
    monitoringStationName: body.monitoringStationName || '',
    issueFollowUp: body.issueFollowUp?.trim() || '',
    issueFollowUpBy: body.issueFollowUp?.trim() ? user.name : undefined,
    issueFollowUpUpdatedAt: body.issueFollowUp?.trim() ? now : undefined,
    ...assetExtras(body),
    createdAt: now,
    updatedAt: now
  }
  validateSensors(sensors, data.catalogs)
  validateAsset(asset, data.catalogs)
  data.assets.push(asset)
  movePksNoteLinks(asset, data)
  await writeData(data)
  return asset
})
