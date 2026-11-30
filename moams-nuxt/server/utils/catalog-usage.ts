import type { CatalogItem, MoamsData } from './types'
import { catalogGroupDefinition } from '~~/shared/system-catalog'

type Usage = { count: number; sources: string[] }

function countValues(values: unknown[], expected: string) {
  return values.reduce<number>((total, value) => total + (value === expected ? 1 : 0), 0)
}

export function catalogUsage(data: MoamsData, item: CatalogItem): Usage {
  const value = item.value
  const assetField: Partial<Record<CatalogItem['group'], string>> = {
    ASSET_CATEGORY: 'category', ASSET_TYPE: 'assetType', ASSET_STATUS: 'status', MANUFACTURER: 'vendor', NETWORK_TYPE: 'networkType',
    MODEL: 'model', ASSET_CONDITION: 'condition', ASSET_CRITICALITY: 'criticality', OWNERSHIP_UNIT: 'ownershipUnit',
    PROVINCE: 'province', REGENCY: 'regency', OPERATING_ENVIRONMENT: 'operatingEnvironment',
    POWER_SOURCE: 'powerSource', TELEMETRY_PROVIDER: 'telemetryProvider', IP_RATING: 'ipRating'
  }
  const maintenanceField: Partial<Record<CatalogItem['group'], string>> = {
    MAINTENANCE_TYPE: 'maintenanceType', TECHNICIAN_TEAM: 'technician'
  }
  const calibrationField: Partial<Record<CatalogItem['group'], string>> = {
    CALIBRATION_TYPE: 'calibrationType', CALIBRATION_VENDOR: 'vendor',
    CALIBRATION_METHOD: 'calibrationMethod', CALIBRATION_RESULT: 'result'
  }
  const sources: string[] = []
  let count = 0
  const assetKey = assetField[item.group]
  const maintenanceKey = maintenanceField[item.group]
  const calibrationKey = calibrationField[item.group]
  if (assetKey) {
    const total = countValues(data.assets.map(asset => (asset as any)[assetKey]), value)
    if (total) { count += total; sources.push(`${total} aset`) }
  }
  if (maintenanceKey) {
    const total = countValues(data.maintenance.map(log => (log as any)[maintenanceKey]), value)
    if (total) { count += total; sources.push(`${total} maintenance`) }
  }
  if (calibrationKey) {
    const total = countValues(data.calibration.map(log => (log as any)[calibrationKey]), value)
    if (total) { count += total; sources.push(`${total} kalibrasi`) }
  }
  if (item.group === 'COMMUNICATION_METHOD' || item.group === 'MEASURED_QUANTITY') {
    const assetTotal = data.assets.reduce((total, asset) => total + (item.group === 'COMMUNICATION_METHOD'
      ? countValues(asset.communicationMethods || [], value)
      : countValues(asset.measuredQuantities || [], value)), 0)
    if (assetTotal) { count += assetTotal; sources.push(`${assetTotal} aset`) }
    if (item.group === 'MEASURED_QUANTITY') {
      const calibrationTotal = data.calibration.reduce((total, log) => total + countValues(log.calibratedParameters || [], value), 0)
      if (calibrationTotal) { count += calibrationTotal; sources.push(`${calibrationTotal} kalibrasi`) }
    }
  }
  if (item.group === 'SENSOR_TYPE' || item.group === 'SENSOR_STATUS' || item.group === 'DATA_QUALITY_FLAG') {
    const total = data.assets.reduce((sum, asset) => sum + (asset.sensors || []).filter(sensor =>
      item.group === 'SENSOR_TYPE' ? sensor.sensorType === value
        : item.group === 'SENSOR_STATUS' ? sensor.status === value
          : sensor.dataQualityFlag === value
    ).length, 0)
    if (total) { count += total; sources.push(`${total} sensor`) }
  }
  if (item.group === 'MAINTENANCE_CHECKLIST') {
    const total = data.maintenance.reduce((sum, log) => sum + countValues(log.checklist || [], value), 0)
    if (total) { count += total; sources.push(`${total} checklist`) }
  }
  if (item.group === 'WAREHOUSE') {
    const total = (data.sparePartLogs || []).filter(log => log.warehouse === value).length
    if (total) { count += total; sources.push(`${total} transaksi suku cadang`) }
  }
  if (item.group === 'SPARE_PART_CATEGORY' || item.group === 'SPARE_PART_UNIT') {
    const key = item.group === 'SPARE_PART_CATEGORY' ? 'category' : 'unit'
    const total = (data.spareParts || []).filter(part => part[key] === value).length
    if (total) { count += total; sources.push(`${total} suku cadang`) }
  }
    if (item.group === 'DOCUMENT_CATEGORY') {
    const total = countValues(data.documents.map(document => document.category), value)
    if (total) { count += total; sources.push(`${total} dokumen`) }
  }
  const children = data.catalogs.filter(child => !child.deleted && child.parentValue === value && (catalogGroupDefinition(child.group) as any)?.parentGroup === item.group).length
  if (children) { count += children; sources.push(`${children} data turunan`) }
  return { count, sources }
}
