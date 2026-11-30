import { matchingMonitoringAssets, monitoringSnapshotForPage, statusStations } from '../../utils/monitoring'
import { presentAssetSummary } from '../../utils/presenters'
import { readData } from '../../utils/store'
import { newestVawsPosition, vawsTrajectoryPositions } from '../../utils/vaws-last-position'

export default defineEventHandler(async () => {
  const data = await readData()
  // Tidak menunggu API monitoring; snapshot basi diperbarui di latar belakang.
  const monitoring = await monitoringSnapshotForPage(data)
  // HF Radar Array: hanya laporan Combined per AOI yang menentukan status.
  const stations = statusStations(monitoring?.stations || [])
  const stationByAssetId = new Map<string, typeof stations[number]>()
  for (const station of stations) {
    for (const asset of matchingMonitoringAssets(station, data.assets)) {
      if (!stationByAssetId.has(asset.id)) stationByAssetId.set(asset.id, station)
    }
  }

  const trajectoryPositions = await vawsTrajectoryPositions(data.assets)

  // Aloptama portable tidak termasuk jaringan tetap.
  const assets = data.assets.filter(asset => !asset.portable).map((asset) => {
    const summary = presentAssetSummary(asset, data)
    const station = stationByAssetId.get(asset.id)
    // Sama dengan dashboard internal: VAWS memakai posisi terbaru yang diketahui.
    const position = asset.category === 'VAWS' ? newestVawsPosition(asset, station, trajectoryPositions.get(asset.id)) : null
    const monitoringStatus = station?.status || 'NO DATA'
    return {
      code: summary.code,
      name: summary.name,
      category: summary.category,
      categoryLabel: summary.categoryLabel,
      vendor: summary.vendor,
      vendorLabel: summary.vendorLabel,
      status: summary.status,
      statusLabel: summary.statusLabel,
      province: summary.province,
      provinceLabel: summary.provinceLabel,
      regencyLabel: summary.regencyLabel,
      latitude: position ? position.latitude : summary.latitude,
      longitude: position ? position.longitude : summary.longitude,
      monitoringSystem: station?.system || '',
      apiStatus: station?.rawStatus || 'NO REPORT',
      // Dibutuhkan agar filter status pada dashboard publik memakai status
      // monitoring yang sama dengan panel Status.
      monitoringStatus,
      availabilityPercent: station?.availabilityPercent,
      positionTimestamp: position?.at || station?.positionTimestamp || station?.lastUpdate,
      isMobile: Boolean(position),
      positionIsLastKnown: Boolean(position) && monitoringStatus !== 'NORMAL' && monitoringStatus !== 'WARNING'
    }
  })

  const calculatedAverageSla = stations.length
    ? Math.round((stations.reduce((total, item) => total + item.availabilityPercent, 0) / stations.length) * 100) / 100
    : 0
  // Sama seperti dashboard internal: seluruh angka dihitung per aloptama,
  // WARNING dipisahkan pada panel Status, dan aset yang belum terpetakan ikut
  // terhitung sebagai NOT OK.
  const assetGroup = (asset: typeof assets[number]) => {
    if (asset.monitoringStatus === 'NORMAL') return 'OK'
    if (asset.monitoringStatus === 'WARNING') return 'WARNING'
    return 'NOT OK'
  }
  const groupTotal = (group: string) => assets.filter(asset => assetGroup(asset) === group).length
  const linkedAssets = assets.filter(asset => asset.monitoringSystem)

  const monitoringSystemSummaries = [...new Set(linkedAssets.map(asset => asset.monitoringSystem))]
    .sort((a, b) => a.localeCompare(b))
    .map((system) => {
      const items = linkedAssets.filter(asset => asset.monitoringSystem === system)
      const average = items.length
        ? items.reduce((total, item) => total + Number(item.availabilityPercent || 0), 0) / items.length
        : 0
      return {
        system,
        total: items.length,
        ok: items.filter(item => item.monitoringStatus === 'NORMAL').length,
        notOk: items.filter(item => item.monitoringStatus !== 'NORMAL').length,
        averageAvailabilityPercent: Math.round(average * 100) / 100
      }
    })
  return {
    assets,
    assetTotal: assets.length,
    monitoringTotal: assets.length,
    monitoringStationTotal: stations.length,
    monitoringOkTotal: groupTotal('OK'),
    monitoringWarningTotal: groupTotal('WARNING'),
    monitoringNotOkTotal: groupTotal('NOT OK'),
    monitoringUnlinkedTotal: assets.filter(asset => !asset.monitoringSystem).length,
    monitoringNoReportTotal: assets.filter(item => item.apiStatus === 'NO REPORT').length,
    linkedAssetTotal: assets.filter(item => item.apiStatus !== 'NO REPORT').length,
    monitoringReportDate: monitoring?.reportDate,
    monitoringSyncedAt: monitoring?.syncedAt,
    monitoringReportMode: monitoring?.reportMode || 'daily',
    monitoringOverallAverageSla: monitoring?.overallAverageSlaPercent || calculatedAverageSla,
    monitoringSystemSummaries
  }
})
