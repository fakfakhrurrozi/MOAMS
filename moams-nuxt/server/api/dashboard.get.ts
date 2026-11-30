import { requireUser } from '../utils/auth'
import { matchingMonitoringAssets, monitoringSnapshotForPage, statusStations } from '../utils/monitoring'
import { presentAssetSummary } from '../utils/presenters'
import { groupCount, readData } from '../utils/store'
import { newestVawsPosition, vawsTrajectoryPositions } from '../utils/vaws-last-position'

export default defineEventHandler(async (event) => {
  await requireUser(event)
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

  // Peta Jaringan Aloptama hanya memuat aloptama tetap; portable dikelola di halamannya sendiri.
  const mapAssets = data.assets.filter(asset => !asset.portable).map((asset) => {
    const summary = presentAssetSummary(asset, data)
    const station = stationByAssetId.get(asset.id)
    // VAWS: posisi terbaru dari laporan monitoring, riwayat trajectory, atau
    // posisi terakhir yang tersimpan, supaya kapal yang mati tetap tampil.
    const position = asset.category === 'VAWS' ? newestVawsPosition(asset, station, trajectoryPositions.get(asset.id)) : null
    const monitoringStatus = station?.status || 'NO DATA'
    return {
      ...summary,
      assetId: asset.id,
      latitude: position ? position.latitude : summary.latitude,
      longitude: position ? position.longitude : summary.longitude,
      monitoringSystem: station?.system || '',
      apiStatus: station?.rawStatus || 'NO REPORT',
      monitoringStatus,
      availabilityPercent: station?.availabilityPercent,
      positionTimestamp: position?.at || station?.positionTimestamp || station?.lastUpdate,
      isMobile: Boolean(position),
      // Kapal tidak mengirim data: posisinya adalah posisi terakhir sebelum mati.
      positionIsLastKnown: Boolean(position) && monitoringStatus !== 'NORMAL' && monitoringStatus !== 'WARNING'
    }
  })

  const vawsStations = stations.filter(item => item.system === 'VAWS')

  // Seluruh angka dashboard dihitung per ALOPTAMA, bukan per stasiun monitoring.
  // Jumlah stasiun pada API tidak selalu sama dengan jumlah aset terdaftar,
  // sehingga panel Status dan hasil filter dulu tidak pernah cocok.
  //
  // Panel Status memisahkan WARNING agar ikut terlihat, sedangkan aset yang
  // belum dipetakan ke stasiun ikut terhitung sebagai NOT OK (memang tidak ada
  // datanya) supaya OK + WARNING + NOT OK selalu sama dengan jumlah aloptama.
  const assetGroup = (asset: typeof mapAssets[number]) => {
    if (asset.monitoringStatus === 'NORMAL') return 'OK'
    if (asset.monitoringStatus === 'WARNING') return 'WARNING'
    return 'NOT OK'
  }
  const groupTotal = (group: string) => mapAssets.filter(asset => assetGroup(asset) === group).length

  // Top Issues memakai kelompok yang sama dengan panel Status, sehingga
  // jumlahnya selalu sama dengan NOT OK. Dulu diambil dari daftar top_issues
  // pilihan API, yang tidak memuat aset tanpa stasiun di API, sehingga panel
  // Status menghitung 10 sementara Top Issues hanya menampilkan 6.
  const assetById = new Map(data.assets.map(asset => [asset.id, asset]))
  const issueFromAsset = (item: typeof mapAssets[number]) => {
    const asset = assetById.get(item.assetId)
    const station = stationByAssetId.get(item.assetId)
    return {
      id: `${station?.system || 'TANPA-API'}:${station?.stationName || item.code}:${item.assetId}`,
      stationName: station?.stationName || item.name,
      system: station?.system || item.categoryLabel || item.category,
      status: station ? (station.rawStatus || station.status) : 'TIDAK ADA DI API',
      monitoringStatus: station?.status || 'NO DATA',
      inApi: Boolean(station),
      availabilityPercent: station?.availabilityPercent ?? null,
      lastUpdate: station?.lastUpdate,
      assetId: item.assetId,
      assetCode: item.code,
      assetName: item.name,
      issueFollowUp: asset?.issueFollowUp || '',
      issueFollowUpBy: asset?.issueFollowUpBy,
      issueFollowUpUpdatedAt: asset?.issueFollowUpUpdatedAt
    }
  }
  const topIssues = mapAssets
    .filter(asset => assetGroup(asset) === 'NOT OK')
    .map(issueFromAsset)
    // Stasiun yang terpantau tetapi bermasalah didahulukan; aset yang tidak
    // ada di API menyusul karena perlu dicek tautan atau pendaftarannya.
    .sort((x, y) => Number(y.inApi) - Number(x.inApi) || (x.availabilityPercent ?? 0) - (y.availabilityPercent ?? 0) || x.stationName.localeCompare(y.stationName))

  // Stasiun API yang bermasalah tetapi belum terdaftar sebagai aset MOAMS.
  // Tidak dihitung di panel Status (yang menghitung aset), jadi ditampilkan
  // terpisah agar tetap terlihat tanpa mengacaukan jumlah.
  const unregisteredIssues = stations
    .filter(station => station.status !== 'NORMAL' && station.status !== 'WARNING')
    .filter(station => !matchingMonitoringAssets(station, data.assets).length)
    .map(station => ({
      id: `${station.system}:${station.stationName}:unregistered`,
      stationName: station.stationName,
      system: station.system,
      status: station.rawStatus || station.status,
      availabilityPercent: station.availabilityPercent,
      lastUpdate: station.lastUpdate
    }))
  const linkedAssets = mapAssets.filter(asset => asset.monitoringSystem)

  // Ringkasan per sistem hanya memakai OK dan NOT OK; WARNING ikut ke NOT OK
  // agar kartunya tetap ringkas dan OK + NOT OK sama dengan total sistemnya.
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
  const activeDowntime = (data.operationalStatusLogs || []).filter(log => !log.recoveredOn).length
  const calculatedAverageSla = stations.length
    ? Math.round((stations.reduce((total, item) => total + item.availabilityPercent, 0) / stations.length) * 100) / 100
    : 0

  return {
    assetsTotal: data.assets.filter(asset => !asset.portable).length,
    monitoringTotal: mapAssets.length,
    monitoringStationTotal: stations.length,
    monitoringOkTotal: groupTotal('OK'),
    monitoringWarningTotal: groupTotal('WARNING'),
    monitoringNotOkTotal: groupTotal('NOT OK'),
    monitoringUnlinkedTotal: mapAssets.filter(asset => !asset.monitoringSystem).length,
    monitoringRawStatusCounts: groupCount(stations, 'rawStatus'),
    monitoringReportDate: monitoring?.reportDate,
    monitoringSyncedAt: monitoring?.syncedAt,
    monitoringGeneratedAt: monitoring?.generatedAtUtc,
    monitoringReportMode: monitoring?.reportMode || 'daily',
    monitoringWindowStart: monitoring?.windowStart,
    monitoringWindowEnd: monitoring?.windowEnd,
    monitoringOverallAverageSla: monitoring?.overallAverageSlaPercent || calculatedAverageSla,
    monitoringSystems: monitoring?.summary || {},
    monitoringSystemSummaries,
    vawsPositionTotal: vawsStations.filter(item => item.latitude != null && item.longitude != null).length,
    vawsTotal: vawsStations.length,
    activeDowntimeTotal: activeDowntime,
    downtimeHistoryTotal: (data.operationalStatusLogs || []).length,
    mapAssets,
    topIssues,
    unregisteredIssues
  }
})
