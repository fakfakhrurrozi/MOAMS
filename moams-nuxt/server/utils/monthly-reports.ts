import { inferAttachmentScope } from './attachments'
import { catalogLabel } from './catalogs'
import { presentCalibration, presentMaintenance } from './presenters'
import { groupCount } from './store'
import type { Asset, MoamsData } from './types'

const monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

function normalizeMonth(value?: string | number) {
  const month = Number(value || new Date().getMonth() + 1)
  return Number.isFinite(month) && month >= 1 && month <= 12 ? month : new Date().getMonth() + 1
}

function normalizeYear(value?: string | number) {
  const year = Number(value || new Date().getFullYear())
  return Number.isFinite(year) && year >= 2000 && year <= 2100 ? year : new Date().getFullYear()
}

function inPeriod(dateValue: string | undefined, month: number, year: number) {
  if (!dateValue) return false
  const [recordYear, recordMonth] = dateValue.split('-').map(Number)
  return recordYear === year && recordMonth === month
}

function assetMonitoringSnapshot(data: MoamsData, asset: Asset) {
  return data.monitoring?.stations.find((station) =>
    station.stationName === asset.monitoringStationName ||
    station.stationName === asset.siteName ||
    station.stationName === asset.name
  )
}

export function buildMonthlyReport(data: MoamsData, filters: { month?: string | number, year?: string | number, assetId?: string }) {
  const month = normalizeMonth(filters.month)
  const year = normalizeYear(filters.year)
  const assets = (filters.assetId ? data.assets.filter(asset => asset.id === filters.assetId) : data.assets)
    .sort((a, b) => a.code.localeCompare(b.code))
  const assetIds = new Set(assets.map(asset => asset.id))

  const maintenance = data.maintenance
    .filter(item => assetIds.has(item.assetId) && inPeriod(item.maintenanceDate, month, year))
    .sort((a, b) => b.maintenanceDate.localeCompare(a.maintenanceDate))
    .map(item => presentMaintenance(item, data))
  const calibration = data.calibration
    .filter(item => assetIds.has(item.assetId) && inPeriod(item.calibrationDate, month, year))
    .sort((a, b) => b.calibrationDate.localeCompare(a.calibrationDate))
    .map(item => presentCalibration(item, data))
  const generalDocuments = data.documents.filter((item) =>
    assetIds.has(item.assetId) &&
    inferAttachmentScope(item) === 'GENERAL' &&
    inPeriod(item.createdAt, month, year)
  )

  const assetStatuses = assets.map((asset) => {
    const monitoring = assetMonitoringSnapshot(data, asset)
    const maintenanceLogs = data.maintenance
      .filter((item) => item.assetId === asset.id)
      .sort((a, b) => b.maintenanceDate.localeCompare(a.maintenanceDate))
    const calibrationLogs = data.calibration
      .filter((item) => item.assetId === asset.id)
      .sort((a, b) => b.calibrationDate.localeCompare(a.calibrationDate))
    return {
      id: asset.id,
      code: asset.code,
      name: asset.name,
      categoryLabel: catalogLabel(data.catalogs, 'ASSET_CATEGORY', asset.category),
      provinceLabel: catalogLabel(data.catalogs, 'PROVINCE', asset.province),
      statusLabel: catalogLabel(data.catalogs, 'ASSET_STATUS', asset.status),
      monitoringStatus: monitoring?.status || 'Belum terhubung',
      availabilityPercent: monitoring?.availabilityPercent ?? null,
      lastMaintenanceDate: maintenanceLogs[0]?.maintenanceDate || '-',
      lastCalibrationDate: calibrationLogs[0]?.calibrationDate || '-',
      followUp: asset.issueFollowUp || '-'
    }
  })

  const maintenanceByType = groupCount(maintenance, 'maintenanceTypeLabel')
  const calibrationByResult = groupCount(calibration, 'resultLabel')
  const activeTotal = assets.filter(asset => asset.status === 'ACTIVE').length
  const offlineMonitoringTotal = assetStatuses.filter(item => /not ok|offline|down|warning|no report/i.test(item.monitoringStatus)).length
  const activitySummary = [
    `${maintenance.length} maintenance tercatat pada periode ${monthNames[month - 1]} ${year}.`,
    `${calibration.length} kalibrasi tercatat pada periode ${monthNames[month - 1]} ${year}.`,
    `${activeTotal} dari ${assets.length} aset berstatus aktif pada metadata aset.`,
    `${offlineMonitoringTotal} aset memiliki status monitoring yang perlu perhatian.`,
    `${generalDocuments.length} dokumen umum dibuat atau diperbarui pada periode ini.`
  ]

  return {
    filters: {
      month,
      year,
      assetId: filters.assetId || '',
      monthLabel: monthNames[month - 1],
      periodLabel: `${monthNames[month - 1]} ${year}`
    },
    summary: {
      assetsTotal: assets.length,
      activeTotal,
      inactiveTotal: assets.length - activeTotal,
      maintenanceTotal: maintenance.length,
      calibrationTotal: calibration.length,
      documentTotal: generalDocuments.length,
      monitoringAlertTotal: offlineMonitoringTotal
    },
    maintenanceByType,
    calibrationByResult,
    assetStatuses,
    maintenanceHistory: maintenance,
    calibrationHistory: calibration,
    activitySummary
  }
}
