import { calibrationStatus } from './store'
import { attachmentFileUrl, attachmentScopeLabel, filterAttachments, inferAttachmentKind, inferAttachmentScope , documentAttachments} from './attachments'
import { catalogItem, catalogLabel } from './catalogs'
import { checklistSensorIds, maintenanceChecklistLabel } from '~~/shared/maintenance-templates'
import type { Asset, AssetDocument, CalibrationLog, MaintenanceLog, MoamsData, OperationalStatusLog } from './types'
import { wigosMetadata } from './wigos-metadata'
import { documentFilesWithDrive } from './drive-sync'

export function presentAssetSummary(asset: Asset, data: MoamsData) {
  return {
    id: asset.id,
    code: asset.code,
    portable: asset.portable === true,
    inventoryNumber: asset.inventoryNumber,
    wigosId: asset.wigosId,
    name: asset.name,
    category: asset.category,
    categoryLabel: catalogLabel(data.catalogs, 'ASSET_CATEGORY', asset.category),
    assetType: asset.assetType,
    procurementYear: asset.procurementYear,
    status: asset.status,
    statusLabel: catalogLabel(data.catalogs, 'ASSET_STATUS', asset.status),
    province: asset.province,
    provinceLabel: catalogLabel(data.catalogs, 'PROVINCE', asset.province),
    regency: asset.regency,
    regencyLabel: catalogLabel(data.catalogs, 'REGENCY', asset.regency, asset.province),
    siteName: asset.siteName,
    latitude: asset.latitude,
    longitude: asset.longitude,
    vendor: asset.vendor,
    vendorLabel: catalogLabel(data.catalogs, 'MANUFACTURER', asset.vendor),
    model: asset.model,
    serialNumber: asset.serialNumber
  }
}

export function presentAssetSensorOption(asset: Asset, data: MoamsData) {
  return {
    ...presentAssetSummary(asset, data),
    sensorsDetailed: (asset.sensors || []).map((sensor) => {
      const quantity = catalogItem(data.catalogs, 'MEASURED_QUANTITY', sensor.measuredQuantity)
      return {
        id: sensor.id,
        name: sensor.name,
        sensorType: sensor.sensorType,
        sensorTypeLabel: catalogLabel(data.catalogs, 'SENSOR_TYPE', sensor.sensorType),
        manufacturer: sensor.manufacturer,
        model: sensor.model,
        serialNumber: sensor.serialNumber,
        imei: sensor.imei,
        measuredQuantity: sensor.measuredQuantity,
        measuredQuantityLabel: sensor.measuredQuantity ? quantity?.label || sensor.measuredQuantity : 'Perangkat pendukung',
        unit: quantity?.metadata?.unit || '-'
      }
    })
  }
}

export function presentAsset(asset: Asset, data: MoamsData) {
  const maintenance = data.maintenance.filter((item) => item.assetId === asset.id)
  const calibration = data.calibration.filter((item) => item.assetId === asset.id)
  const documents = data.documents.filter((item) => item.assetId === asset.id && inferAttachmentScope(item) === 'GENERAL')
  const latestMaintenance = [...maintenance].sort((a, b) => b.maintenanceDate.localeCompare(a.maintenanceDate))[0]
  const latestCalibration = [...calibration].sort((a, b) => b.calibrationDate.localeCompare(a.calibrationDate))[0]
  const replacementLog = presentSensorReplacementLog(asset, maintenance, data)

  return {
    ...asset,
    categoryLabel: catalogLabel(data.catalogs, 'ASSET_CATEGORY', asset.category),
    assetTypeLabel: catalogLabel(data.catalogs, 'ASSET_TYPE', asset.assetType, asset.category),
    vendorLabel: catalogLabel(data.catalogs, 'MANUFACTURER', asset.vendor),
    modelLabel: catalogLabel(data.catalogs, 'MODEL', asset.model, asset.vendor),
    statusLabel: catalogLabel(data.catalogs, 'ASSET_STATUS', asset.status),
    provinceLabel: catalogLabel(data.catalogs, 'PROVINCE', asset.province),
    regencyLabel: catalogLabel(data.catalogs, 'REGENCY', asset.regency, asset.province),
    ownershipUnitLabel: catalogLabel(data.catalogs, 'OWNERSHIP_UNIT', asset.ownershipUnit),
    networkTypeLabel: catalogLabel(data.catalogs, 'NETWORK_TYPE', asset.networkType),
    conditionLabel: catalogLabel(data.catalogs, 'ASSET_CONDITION', asset.condition),
    criticalityLabel: catalogLabel(data.catalogs, 'ASSET_CRITICALITY', asset.criticality),
    operatingEnvironmentLabel: catalogLabel(data.catalogs, 'OPERATING_ENVIRONMENT', asset.operatingEnvironment),
    powerSourceLabel: catalogLabel(data.catalogs, 'POWER_SOURCE', asset.powerSource),
    telemetryProviderLabel: catalogLabel(data.catalogs, 'TELEMETRY_PROVIDER', asset.telemetryProvider),
    ipRatingLabel: catalogLabel(data.catalogs, 'IP_RATING', asset.ipRating),
    communicationMethodsDetailed: (asset.communicationMethods || []).map(value => ({ value, label: catalogLabel(data.catalogs, 'COMMUNICATION_METHOD', value) })),
    measuredQuantitiesDetailed: (asset.measuredQuantities || []).map((value) => {
      const quantity = catalogItem(data.catalogs, 'MEASURED_QUANTITY', value)
      return { value, label: quantity?.label || value, unit: quantity?.metadata?.unit || '-' }
    }),
    sensorsDetailed: (asset.sensors || []).map(sensor => {
      const quantity = catalogItem(data.catalogs, 'MEASURED_QUANTITY', sensor.measuredQuantity)
      const sensorCalibration = [...calibration]
        .filter(log => (log.sensorIds || []).includes(sensor.id))
        .sort((a, b) => b.calibrationDate.localeCompare(a.calibrationDate))[0]
      const replacements = replacementLog.filter(item => item.sensorIds.includes(sensor.id))
      const installedSince = replacements[0]?.maintenanceDate || ''
      // Kalibrasi sebelum tanggal penggantian berlaku untuk unit lama, bukan
      // unit yang sekarang terpasang.
      const calibrationIsForCurrentUnit = Boolean(sensorCalibration) && (!installedSince || sensorCalibration!.calibrationDate >= installedSince)
      const calibrationState = sensorCalibration ? calibrationStatus(sensorCalibration) : null
      return {
        ...sensor,
        isSupportDevice: !sensor.measuredQuantity,
        sensorTypeLabel: catalogLabel(data.catalogs, 'SENSOR_TYPE', sensor.sensorType),
        statusLabel: catalogLabel(data.catalogs, 'SENSOR_STATUS', sensor.status),
        dataQualityFlagLabel: catalogLabel(data.catalogs, 'DATA_QUALITY_FLAG', sensor.dataQualityFlag),
        measuredQuantityLabel: sensor.measuredQuantity ? quantity?.label || sensor.measuredQuantity : 'Perangkat pendukung',
        unit: quantity?.metadata?.unit || '-',
        latestCalibration: sensorCalibration,
        latestCalibrationStatus: calibrationState?.status || null,
        latestCalibrationStatusLabel: calibrationState?.label || null,
        calibrationIsForCurrentUnit,
        installedSince,
        replacementCount: replacements.length
      }
    }),
    sensorReplacementLog: replacementLog,
    maintenanceCount: maintenance.length,
    calibrationCount: calibration.length,
    documentCount: documents.length,
    latestMaintenance,
    latestCalibration,
    wigosMetadata: wigosMetadata(asset, data)
  }
}

/**
 * Log penggantian sensor sebuah aset, terbaru lebih dulu. Satu perangkat
 * yang tercatat sebagai beberapa sensor (misalnya kecepatan dan arah angin)
 * digabung menjadi satu baris.
 */
export function presentSensorReplacementLog(asset: Asset | undefined, maintenance: MaintenanceLog[], data: MoamsData) {
  const rows = maintenance.flatMap(log => {
    const groups = new Map<string, NonNullable<MaintenanceLog['sensorReplacements']>>()
    for (const entry of log.sensorReplacements || []) {
      const list = groups.get(entry.groupId) || []
      list.push(entry)
      groups.set(entry.groupId, list)
    }
    return [...groups.values()].map(([pertama, ...lain]) => ({ entries: [pertama!, ...lain], pertama: pertama! })).map(({ entries, pertama }) => ({
      id: `${log.id}:${pertama.groupId}`,
      maintenanceId: log.id,
      maintenanceDisplayId: `MT-${log.maintenanceDate.slice(0, 4)}-${log.id.slice(-6).toUpperCase()}`,
      maintenanceDate: log.maintenanceDate,
      maintenanceTypeLabel: catalogLabel(data.catalogs, 'MAINTENANCE_TYPE', log.maintenanceType),
      technicianLabel: catalogLabel(data.catalogs, 'TECHNICIAN_TEAM', log.technician),
      groupId: pertama.groupId,
      sensorIds: entries.map(entry => entry.sensorId),
      sensorNames: entries.map(entry => asset?.sensors?.find(sensor => sensor.id === entry.sensorId)?.name || 'Sensor sudah dihapus'),
      previous: pertama.previous,
      replacement: pertama.replacement,
      reason: pertama.reason || ''
    }))
  })
  return rows.sort((a, b) => b.maintenanceDate.localeCompare(a.maintenanceDate) || b.maintenanceId.localeCompare(a.maintenanceId))
}

export function presentOperationalStatusLog(log: OperationalStatusLog, data: MoamsData) {
  const start = new Date(`${log.startedOn}T00:00:00Z`).getTime()
  const lastInactive = new Date(`${log.lastInactiveOn}T00:00:00Z`).getTime()
  const durationDays = Number.isFinite(start) && Number.isFinite(lastInactive)
    ? Math.max(1, Math.round((lastInactive - start) / 86400000) + 1)
    : 1
  return {
    ...log,
    durationDays,
    active: !log.recoveredOn,
    asset: data.assets.find(asset => asset.id === log.assetId)
  }
}

export function presentMaintenance(log: MaintenanceLog, data: MoamsData) {
  const asset = data.assets.find((item) => item.id === log.assetId)
  const maintainedSensorIds = [...new Set([...(log.sensorIds || []), ...checklistSensorIds(log.checklist)])]
  const maintainedSensors = maintainedSensorIds
    .map((id) => asset?.sensors?.find(sensor => sensor.id === id))
    .filter(Boolean)
    .map((sensor) => {
      const quantity = catalogItem(data.catalogs, 'MEASURED_QUANTITY', sensor!.measuredQuantity)
      return {
        ...sensor!,
        sensorTypeLabel: catalogLabel(data.catalogs, 'SENSOR_TYPE', sensor!.sensorType),
        measuredQuantityLabel: quantity?.label || sensor!.measuredQuantity,
        unit: quantity?.metadata?.unit || '-'
      }
    })
  const documents = filterAttachments(data.documents, 'MAINTENANCE', log.id, 'DOCUMENT').map((item) => presentDocument(item, data))
  const photos = filterAttachments(data.documents, 'MAINTENANCE', log.id, 'PHOTO').map((item) => presentDocument(item, data))
  return {
    ...log,
    displayId: `MT-${log.maintenanceDate.slice(0, 4)}-${log.id.slice(-6).toUpperCase()}`,
    maintenanceTypeLabel: catalogLabel(data.catalogs, 'MAINTENANCE_TYPE', log.maintenanceType),
    technicianLabel: catalogLabel(data.catalogs, 'TECHNICIAN_TEAM', log.technician),
    checklistLabels: log.checklist.map((value) => {
      const label = maintenanceChecklistLabel({ asset, maintenanceType: log.maintenanceType, value, catalogs: data.catalogs, templates: data.maintenanceTemplates })
      return label !== value ? label : catalogLabel(data.catalogs, 'MAINTENANCE_CHECKLIST', value)
    }),
    maintainedSensors,
    sensorReplacementLog: presentSensorReplacementLog(asset, [log], data),
    documents,
    photos,
    asset,
    assetCode: asset?.code,
    assetName: asset?.name
  }
}

export function presentCalibration(log: CalibrationLog, data: MoamsData) {
  const asset = data.assets.find((item) => item.id === log.assetId)
  const calibratedSensors = (log.sensorIds || []).map(id => asset?.sensors?.find(sensor => sensor.id === id)).filter(Boolean)
  const status = calibrationStatus(log)
  const documents = filterAttachments(data.documents, 'CALIBRATION', log.id, 'DOCUMENT').map((item) => presentDocument(item, data))
  return {
    ...log,
    displayId: `CAL-${log.calibrationDate.slice(0, 4)}-${log.id.slice(-6).toUpperCase()}`,
    resultLabel: catalogLabel(data.catalogs, 'CALIBRATION_RESULT', log.result),
    vendorLabel: catalogLabel(data.catalogs, 'CALIBRATION_VENDOR', log.vendor),
    calibrationTypeLabel: catalogLabel(data.catalogs, 'CALIBRATION_TYPE', log.calibrationType),
    calibrationMethodLabel: catalogLabel(data.catalogs, 'CALIBRATION_METHOD', log.calibrationMethod),
    calibratedParametersDetailed: (log.calibratedParameters || []).map((value) => {
      const parameter = catalogItem(data.catalogs, 'MEASURED_QUANTITY', value)
      return { value, label: parameter?.label || value, unit: parameter?.metadata?.unit || '-' }
    }),
    calibratedSensors,
    calibratedSensorTypesDetailed: (log.calibratedSensorTypes || []).map((value) => ({
      value,
      label: catalogLabel(data.catalogs, 'SENSOR_TYPE', value)
    })),
    status: status.status,
    statusLabel: status.label,
    daysLeft: status.daysLeft,
    documents,
    asset,
    assetCode: asset?.code,
    assetName: asset?.name
  }
}

export function presentDocument(document: AssetDocument, data: MoamsData) {
  const asset = data.assets.find((item) => item.id === document.assetId)
  const scope = inferAttachmentScope(document)
  const kind = inferAttachmentKind(document)
  // Berkas yang sudah di Google Drive ditautkan langsung ke Drive.
  const attachments = documentFilesWithDrive(document).map((item) => ({
    ...item,
    url: item.driveStatus === 'uploaded' && item.driveUrl
      ? item.driveUrl
      : `${attachmentFileUrl(document.id)}?file=${encodeURIComponent(item.id)}`
  }))
  const drivePending = attachments.filter(item => item.driveStatus === 'pending').length
  const driveUploaded = attachments.filter(item => item.driveStatus === 'uploaded').length
  // Dokumen berkas tunggal (lampiran maintenance/kalibrasi): status Drive berkasnya
  // juga ditampilkan di tingkat dokumen.
  const primary = document.storedFileName ? attachments.find(item => item.storedFileName === document.storedFileName) : undefined
  const primaryDrive = primary
    ? { driveStatus: primary.driveStatus, driveFileId: primary.driveFileId, driveUrl: primary.driveUrl, driveFolderPath: primary.driveFolderPath, driveUploadedAt: primary.driveUploadedAt }
    : {}
  return {
    ...document,
    ...primaryDrive,
    scope,
    kind,
    attachments,
    fileCount: attachments.length,
    fileUrl: document.storedFileName
      ? (attachments[0]?.driveStatus === 'uploaded' && attachments[0].driveUrl ? attachments[0].driveUrl : attachmentFileUrl(document.id))
      : document.externalUrl || document.fileUrl || '#',
    // Ringkasan untuk lencana di halaman: 'drive' (semua di Drive), 'pending', atau null (berkas lama/tautan).
    driveState: drivePending ? 'pending' : driveUploaded ? 'drive' : null,
    drivePendingCount: drivePending,
    driveError: attachments.find(item => item.driveStatus === 'pending' && item.driveError)?.driveError || null,
    isExternalLink: Boolean(!document.storedFileName && document.externalUrl),
    isGoogleDoc: document.linkProvider === 'GOOGLE',
    categoryLabel: scope === 'GENERAL'
      ? catalogLabel(data.catalogs, 'DOCUMENT_CATEGORY', document.category)
      : attachmentScopeLabel(scope, kind),
    isImage: (kind === 'PHOTO' || Boolean(document.mimeType?.toLowerCase().startsWith('image/')))
      && !document.externalUrl,
    asset,
    assetCode: asset?.code,
    assetName: asset?.name
  }
}
