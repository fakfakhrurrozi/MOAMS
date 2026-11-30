import {
  APPLICATION_AREAS, CLIMATE_ZONES, codeLabel, DATA_LEVELS, DATA_POLICIES, INTERNATIONAL_EXCHANGE,
  OPERATING_STATUS, REFERENCE_TIMES, REPRESENTATIVENESS, SAMPLING_STRATEGIES, STATION_TYPES,
  SURFACE_COVER, SURFACE_COVER_SCHEME, SURFACE_ROUGHNESS, WMDS_CATEGORIES, WMDS_ELEMENTS, WMO_REGION, WMO_TERRITORY
} from '~~/shared/wigos-metadata'
import { catalogItem, catalogLabel } from './catalogs'
import type { Asset, MoamsData } from './types'

/**
 * Kelengkapan metadata aset terhadap WIGOS Metadata Standard (WMO-No. 1192).
 * Setiap elemen dinilai: berlaku untuk aset ini atau tidak, sudah terisi atau
 * belum, nilainya, dan dari mana nilainya diambil. Persentase utama dihitung
 * dari elemen wajib (M) ditambah elemen bersyarat (C) yang syaratnya terpenuhi.
 */

const filled = (value: unknown) => Array.isArray(value)
  ? value.length > 0
  : typeof value === 'number' ? Number.isFinite(value) : String(value ?? '').trim().length > 0

const REMOTE_SENSING = new Set(['HF_RADAR_MONOPOLES', 'HF_RADAR_ARRAY', 'RADAR_MARITIM'])

export function wigosMetadata(asset: Asset, data: MoamsData) {
  const sensors = (asset.sensors || []).filter(sensor => sensor.measuredQuantity)
  const calibration = data.calibration.filter(log => log.assetId === asset.id)
  const maintenance = data.maintenance.filter(log => log.assetId === asset.id)
    .sort((a, b) => b.maintenanceDate.localeCompare(a.maintenanceDate))
  const mobile = /Mobile$/.test(asset.stationType || '')
  const remote = REMOTE_SENSING.has(asset.category)
  const operating = OPERATING_STATUS[asset.status]

  /** Elemen per sensor: terisi bila seluruh sensor pengukur sudah terisi. */
  const perSensor = (pick: (sensor: (typeof sensors)[number]) => unknown) => {
    const done = sensors.filter(sensor => filled(pick(sensor))).length
    return { ok: sensors.length > 0 && done === sensors.length, value: sensors.length ? `${done}/${sensors.length} sensor terisi` : '' }
  }
  const unit = (quantity: string) => catalogItem(data.catalogs, 'MEASURED_QUANTITY', quantity)?.metadata?.unit
  const quantities = [...new Set(sensors.map(sensor => sensor.measuredQuantity))]
  const qualityFlagged = sensors.some(sensor => sensor.dataQualityFlag && sensor.dataQualityFlag !== 'NOT_EVALUATED')
  const uncertainty = perSensor(sensor => sensor.measurementUncertainty)
  const calibratedSensors = sensors.filter(sensor => calibration.some(log => (log.sensorIds || []).includes(sensor.id)))
  const contact = [asset.technicalContactName, asset.technicalContactPhone || asset.technicalContactEmail].filter(Boolean).join(' - ')
  const ownership = [catalogLabel(data.catalogs, 'OWNERSHIP_UNIT', asset.ownershipUnit), asset.networkOperatingAuthority]
    .filter((value, index, list) => value && value !== '-' && list.indexOf(value) === index).join(' / ')

  // nilai, terisi, berlaku, sumber
  const values: Record<string, { value: string; ok: boolean; applies?: boolean; source: string }> = {
    '1-01': { value: quantities.map(q => catalogLabel(data.catalogs, 'MEASURED_QUANTITY', q)).join(', '), ok: quantities.length > 0, source: 'Detail Alat: besaran sensor' },
    '1-02': { value: quantities.map(q => `${catalogLabel(data.catalogs, 'MEASURED_QUANTITY', q)} (${unit(q) || '?'})`).join(', '), ok: quantities.length > 0 && quantities.every(q => unit(q)), applies: quantities.length > 0, source: 'Master Data: satuan besaran' },
    '1-03': { value: asset.installationDate ? `Sejak ${asset.installationDate} hingga sekarang` : '', ok: filled(asset.installationDate), source: 'Data Dasar: tanggal instalasi' },
    '1-04': { value: mobile ? 'Lintasan kapal (posisi berubah setiap laporan)' : remote ? 'Area cakupan radar dari lokasi site' : (asset.latitude || asset.longitude) ? `Titik ${asset.latitude}, ${asset.longitude}` : '', ok: mobile || remote || Boolean(asset.latitude || asset.longitude), source: 'Turunan dari jenis stasiun dan koordinat' },
    '1-05': { value: codeLabel(REPRESENTATIVENESS, asset.representativeness), ok: filled(asset.representativeness), source: 'Metadata WIGOS' },
    '2-01': { value: (asset.applicationAreas || []).map(value => codeLabel(APPLICATION_AREAS, value)).join(', '), ok: filled(asset.applicationAreas), source: 'Metadata WIGOS' },
    '2-02': { value: asset.programmeAffiliation || '', ok: filled(asset.programmeAffiliation), source: 'Metadata WIGOS' },
    '3-01': { value: WMO_REGION.label, ok: true, applies: asset.stationType === 'landFixed', source: 'Otomatis (wilayah Indonesia)' },
    '3-02': { value: WMO_TERRITORY.label, ok: true, applies: asset.stationType === 'landFixed', source: 'Otomatis (wilayah Indonesia)' },
    '3-03': { value: asset.name, ok: filled(asset.name), source: 'Data Dasar: nama aset' },
    '3-04': { value: codeLabel(STATION_TYPES, asset.stationType), ok: filled(asset.stationType), source: 'Metadata WIGOS' },
    '3-06': { value: asset.wigosId || '', ok: filled(asset.wigosId), source: 'Data Dasar: WIGOS ID' },
    '3-07': {
      value: mobile ? 'Posisi kapal dari data VAWS (WGS-84)' : `${asset.latitude}, ${asset.longitude}; elevasi ${asset.elevationMeters ?? '-'} m (WGS-84)`,
      ok: mobile || Boolean(asset.latitude || asset.longitude), source: 'Data Dasar: koordinat dan elevasi'
    },
    '3-08': { value: [...(asset.communicationMethods || []).map(value => catalogLabel(data.catalogs, 'COMMUNICATION_METHOD', value)), asset.telemetryProvider ? catalogLabel(data.catalogs, 'TELEMETRY_PROVIDER', asset.telemetryProvider) : ''].filter(Boolean).join(', '), ok: filled(asset.communicationMethods), source: 'Detail Alat: metode komunikasi' },
    '3-09': { value: operating?.label || asset.status, ok: Boolean(operating), source: 'Otomatis dari status operasional aset' },
    '3-10': { value: asset.stationCluster || '', ok: filled(asset.stationCluster), source: 'Metadata WIGOS' },
    '4-01': { value: codeLabel(SURFACE_COVER, asset.surfaceCover), ok: filled(asset.surfaceCover), source: 'Metadata WIGOS' },
    '4-02': { value: asset.surfaceCover ? SURFACE_COVER_SCHEME : '', ok: filled(asset.surfaceCover), applies: !mobile, source: 'Otomatis bila tutupan permukaan diisi' },
    '4-03': { value: asset.topography || '', ok: filled(asset.topography), source: 'Metadata WIGOS' },
    '4-04': { value: asset.eventsAtFacility || '', ok: filled(asset.eventsAtFacility), source: 'Metadata WIGOS, ditambah Riwayat Status' },
    '4-05': { value: [asset.surroundingsDescription, asset.obstaclesDescription, asset.instrumentLayout].filter(Boolean).join(' | '), ok: filled(asset.surroundingsDescription) || filled(asset.obstaclesDescription), source: 'Data Dasar: lingkungan sekitar, halangan, layout' },
    '4-06': { value: codeLabel(SURFACE_ROUGHNESS, asset.surfaceRoughness), ok: filled(asset.surfaceRoughness), source: 'Metadata WIGOS' },
    '4-07': { value: [codeLabel(CLIMATE_ZONES, asset.climateZone), asset.climatologicalDescription].filter(Boolean).join(' - '), ok: filled(asset.climateZone), source: 'Metadata WIGOS' },
    '5-01': { value: remote ? 'Penginderaan jauh berbasis darat (remote sensing)' : 'Pembacaan otomatis (automatic reading)', ok: true, source: 'Otomatis dari kategori aset' },
    '5-02': { ...perSensor(sensor => sensor.operatingPrinciple), source: 'Detail Alat: prinsip kerja sensor' },
    '5-03': { value: [asset.instrumentSpecifications, perSensor(sensor => sensor.measurementRange || sensor.accuracy).value].filter(Boolean).join(' | '), ok: filled(asset.instrumentSpecifications) || sensors.some(sensor => sensor.measurementRange || sensor.accuracy), source: 'Detail Alat: rentang ukur/akurasi; spesifikasi instrumen' },
    '5-04': { value: [...new Set(sensors.map(sensor => catalogLabel(data.catalogs, 'SENSOR_STATUS', sensor.status)))].join(', '), ok: sensors.length > 0, source: 'Detail Alat: status sensor' },
    '5-05': { ...perSensor(sensor => sensor.heightAboveGroundCm), applies: sensors.length > 0 && !remote, source: 'Detail Alat: ketinggian dari permukaan' },
    '5-06': { ...perSensor(sensor => sensor.shielding), applies: sensors.length > 0 && !remote, source: 'Detail Alat: shielding/pelindung' },
    '5-07': { value: asset.calibrationIntervalMonths ? `Setiap ${asset.calibrationIntervalMonths} bulan` : '', ok: filled(asset.calibrationIntervalMonths), source: 'Detail Alat: interval kalibrasi' },
    '5-08': { value: sensors.length ? `${calibratedSensors.length}/${sensors.length} sensor punya catatan kalibrasi` : '', ok: sensors.length > 0 && calibratedSensors.length === sensors.length, applies: sensors.length > 0, source: 'Modul Kalibrasi' },
    '5-09': { ...perSensor(sensor => sensor.model && sensor.serialNumber), source: 'Detail Alat: model dan serial number' },
    '5-10': { value: data.maintenanceTemplates.some(item => item.category === asset.category && item.maintenanceType === 'PREVENTIVE' && item.active) ? 'Template maintenance preventive kategori ini' : '', ok: data.maintenanceTemplates.some(item => item.category === asset.category && item.maintenanceType === 'PREVENTIVE' && item.active), source: 'Panel Kontrol: template maintenance' },
    '5-11': { value: maintenance[0] ? catalogLabel(data.catalogs, 'TECHNICIAN_TEAM', maintenance[0].technician) : '', ok: maintenance.length > 0, source: 'Modul Maintenance' },
    '5-12': { value: perSensor(sensor => sensor.installationPoint).value, ok: sensors.some(sensor => sensor.installationPoint), applies: false, source: 'Detail Alat: titik pemasangan' },
    '5-13': { value: maintenance.length ? `${maintenance.length} catatan, terakhir ${maintenance[0]?.maintenanceDate}` : '', ok: maintenance.length > 0, source: 'Modul Maintenance' },
    '5-14': { value: '', ok: false, source: 'Belum dicatat di MOAMS' },
    '5-15': { ...perSensor(sensor => sensor.sitingExposure), applies: sensors.length > 0, source: 'Detail Alat: siting dan exposure' },
    '6-03': { value: codeLabel(SAMPLING_STRATEGIES, asset.samplingStrategy), ok: filled(asset.samplingStrategy), source: 'Metadata WIGOS' },
    '6-04': { ...perSensor(sensor => sensor.averagingMethod), source: 'Detail Alat: metode averaging' },
    '6-06': { value: asset.samplingIntervalSeconds ? `${asset.samplingIntervalSeconds} detik` : '', ok: filled(asset.samplingIntervalSeconds), source: 'Detail Alat: interval sampling' },
    '6-08': { value: asset.observationSchedule || '', ok: filled(asset.observationSchedule), source: 'Metadata WIGOS' },
    '7-01': { ...perSensor(sensor => sensor.dataProcessingMethod), source: 'Detail Alat: metode pemrosesan' },
    '7-02': { value: asset.processingCentre || '', ok: filled(asset.processingCentre), source: 'Metadata WIGOS' },
    '7-03': { value: asset.transmissionIntervalMinutes ? `${asset.transmissionIntervalMinutes} menit` : '', ok: filled(asset.transmissionIntervalMinutes), source: 'Detail Alat: interval pengiriman' },
    '7-04': { value: asset.spatialReportingInterval || '', ok: filled(asset.spatialReportingInterval), applies: mobile || remote, source: 'Metadata WIGOS' },
    '7-05': { value: asset.firmwareVersion || '', ok: filled(asset.firmwareVersion), source: 'Detail Alat: versi firmware' },
    '7-06': { value: codeLabel(DATA_LEVELS, asset.dataLevel), ok: filled(asset.dataLevel), source: 'Metadata WIGOS' },
    '7-07': { value: asset.dataFormat || '', ok: filled(asset.dataFormat), source: 'Metadata WIGOS' },
    '7-09': { ...perSensor(sensor => sensor.averagingMethod), source: 'Detail Alat: metode averaging' },
    '7-10': { value: codeLabel(REFERENCE_TIMES, asset.referenceTime), ok: filled(asset.referenceTime), source: 'Metadata WIGOS' },
    '7-11': { value: asset.referenceDatum || '', ok: filled(asset.referenceDatum), applies: quantities.includes('WATER_LEVEL'), source: 'Metadata WIGOS' },
    '7-13': { value: asset.reportingLatencyMinutes != null ? `${asset.reportingLatencyMinutes} menit` : '', ok: filled(asset.reportingLatencyMinutes), source: 'Metadata WIGOS' },
    '7-14': { value: codeLabel(INTERNATIONAL_EXCHANGE, asset.internationalExchange), ok: filled(asset.internationalExchange), source: 'Metadata WIGOS' },
    '8-01': { ...uncertainty, source: 'Detail Alat: ketidakpastian pengukuran' },
    '8-03': { value: qualityFlagged ? 'Flag kualitas sensor tercatat' : '', ok: qualityFlagged, source: 'Detail Alat: flag kualitas data' },
    '8-04': { value: asset.qualityFlaggingSystem || '', ok: filled(asset.qualityFlaggingSystem), applies: qualityFlagged || filled(asset.qualityFlaggingSystem), source: 'Metadata WIGOS' },
    '8-05': { value: calibration.length ? [...new Set(calibration.map(log => catalogLabel(data.catalogs, 'CALIBRATION_VENDOR', log.vendor)))].join(', ') : '', ok: calibration.some(log => log.certificateNumber), applies: sensors.some(sensor => sensor.measurementUncertainty), source: 'Modul Kalibrasi: laboratorium dan sertifikat' },
    '9-01': { value: ownership, ok: filled(ownership), source: 'Data Dasar: unit pemilik dan otoritas pengelola' },
    '9-02': { value: codeLabel(DATA_POLICIES, asset.dataPolicy), ok: filled(asset.dataPolicy), source: 'Metadata WIGOS' },
    '10-01': { value: contact, ok: filled(asset.technicalContactName), source: 'Kontak & Operasi: kontak teknis' }
  }

  const elements = WMDS_ELEMENTS.map(element => {
    const item = values[element.id] || { value: '', ok: false, source: '' }
    const applies = element.status === 'M' || (element.status === 'C' && item.applies !== false)
    return {
      ...element,
      category: element.category,
      categoryLabel: WMDS_CATEGORIES[element.category],
      value: item.value,
      filled: item.ok,
      required: applies && element.status !== 'O',
      source: item.source
    }
  })
  const required = elements.filter(element => element.required)
  const requiredFilled = required.filter(element => element.filled)
  return {
    standard: 'WMO-No. 1192 (WIGOS Metadata Standard)',
    percent: required.length ? Math.round(requiredFilled.length / required.length * 100) : 0,
    requiredFilled: requiredFilled.length,
    requiredTotal: required.length,
    allFilled: elements.filter(element => element.filled).length,
    allTotal: elements.length,
    missingRequired: required.filter(element => !element.filled).map(element => `${element.id} ${element.label}`),
    elements
  }
}
