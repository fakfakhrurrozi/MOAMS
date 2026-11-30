import { requireUser } from '../../utils/auth'
import { presentPortables, presentUsage } from '../../utils/portable'
import { readData } from '../../utils/store'

/** Detail satu aloptama portable: ringkasan, metadata, sensor, penggunaan, maintenance, kalibrasi. */
export default defineEventHandler(async (event) => {
  await requireUser(event)
  const id = getRouterParam(event, 'id') || ''
  const data = await readData()
  const asset = data.assets.find(item => item.id === id && item.portable)
  if (!asset) throw createError({ statusCode: 404, statusMessage: 'Aloptama portable tidak ditemukan' })
  const ringkasan = presentPortables(data).find(item => item.id === id)!
  const label = (group: string, value?: string, parent?: string) => data.catalogs.find(item =>
    item.group === group && item.value === value && (parent === undefined || item.parentValue === parent))?.label || value || ''
  return {
    ...ringkasan,
    asset: {
      id: asset.id,
      code: asset.code,
      name: asset.name,
      category: asset.category,
      assetType: asset.assetType,
      assetTypeLabel: label('ASSET_TYPE', asset.assetType, asset.category),
      vendor: asset.vendor,
      model: asset.model,
      serialNumber: asset.serialNumber,
      inventoryNumber: asset.inventoryNumber,
      procurementYear: asset.procurementYear,
      status: asset.status,
      condition: asset.condition,
      ownershipUnit: asset.ownershipUnit,
      ownershipUnitLabel: label('OWNERSHIP_UNIT', asset.ownershipUnit),
      siteName: asset.siteName,
      province: asset.province,
      regency: asset.regency,
      description: asset.description,
      notes: asset.notes,
      calibrationIntervalMonths: asset.calibrationIntervalMonths,
      sensors: (asset.sensors || []).map(sensor => ({
        ...sensor,
        sensorTypeLabel: label('SENSOR_TYPE', sensor.sensorType),
        measuredQuantityLabel: label('MEASURED_QUANTITY', sensor.measuredQuantity)
      }))
    },
    usages: presentUsage(data, (data.portableUsage || []).filter(item => item.assetId === id)),
    maintenanceLogs: data.maintenance
      .filter(item => item.assetId === id)
      .sort((a, b) => b.maintenanceDate.localeCompare(a.maintenanceDate))
      .map(item => ({ id: item.id, date: item.maintenanceDate, type: item.maintenanceType, typeLabel: label('MAINTENANCE_TYPE', item.maintenanceType), technician: item.technician, description: item.description })),
    calibrationLogs: data.calibration
      .filter(item => item.assetId === id)
      .sort((a, b) => b.calibrationDate.localeCompare(a.calibrationDate))
      .map(item => ({ id: item.id, date: item.calibrationDate, expiryDate: item.expiryDate, result: item.result, resultLabel: label('CALIBRATION_RESULT', item.result), vendor: label('CALIBRATION_VENDOR', item.vendor), certificateNumber: item.certificateNumber }))
  }
})
