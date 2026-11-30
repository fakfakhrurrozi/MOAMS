import { assertCatalogValue } from './catalogs'
import type { AssetSensor, CatalogItem } from './types'

const legacySensorNames: Record<string, string> = {
  AIR_TEMPERATURE: 'Sensor Suhu Udara', RELATIVE_HUMIDITY: 'Sensor Kelembapan',
  AIR_PRESSURE: 'Barometer', WIND_SPEED: 'Anemometer', WIND_DIRECTION: 'Wind Vane',
  PRECIPITATION: 'Rain Gauge', SEA_SURFACE_TEMPERATURE: 'Sensor Suhu Permukaan Laut',
  WAVE_HEIGHT: 'Wave Sensor', WAVE_PERIOD: 'Wave Period Sensor', WAVE_DIRECTION: 'Wave Direction Sensor',
  WATER_LEVEL: 'Water Level Sensor', SURFACE_CURRENT_SPEED: 'Current Speed Sensor',
  SURFACE_CURRENT_DIRECTION: 'Current Direction Sensor', VESSEL_TARGET: 'Radar Target Sensor'
}
const legacySensorTypes: Record<string, string> = {
  AIR_TEMPERATURE: 'Thermometer', RELATIVE_HUMIDITY: 'Hygrometer', AIR_PRESSURE: 'Barometer',
  WIND_SPEED: 'Anemometer', WIND_DIRECTION: 'Wind Vane', PRECIPITATION: 'Rain Gauge',
  WATER_LEVEL: 'Water Level Sensor', WAVE_HEIGHT: 'Wave Sensor',
  WAVE_PERIOD: 'Wave Sensor', WAVE_DIRECTION: 'Wave Sensor', SURFACE_CURRENT_SPEED: 'Current Sensor',
  SURFACE_CURRENT_DIRECTION: 'Current Sensor', VESSEL_TARGET: 'Radar Sensor'
}

function idPart(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function legacyId(ownerId: string, value: string, index: number) {
  return `legacy-${idPart(ownerId || 'asset')}-${idPart(value)}-${index + 1}`
}

export function sensorsFromLegacyQuantities(values: string[] = [], ownerId = 'asset'): AssetSensor[] {
  return [...new Set(values)].map((value, index) => ({
    id: legacyId(ownerId, value, index),
    name: legacySensorNames[value] || value,
    sensorType: legacySensorTypes[value] || 'Sensor Lainnya',
    measuredQuantity: value,
    status: 'OPERATIONAL',
    description: 'Dibentuk otomatis dari data besaran terukur lama.'
  }))
}

export function normalizeSensors(sensors: AssetSensor[] | undefined, legacyQuantities: string[] = [], ownerId = 'asset') {
  const source = sensors?.length ? sensors : sensorsFromLegacyQuantities(legacyQuantities, ownerId)
  const expectedLegacyPrefix = `legacy-${idPart(ownerId)}-`
  return source.map((sensor, index) => ({
    id: sensor.id?.startsWith('legacy-') && !sensor.id.startsWith(expectedLegacyPrefix)
      ? legacyId(ownerId, sensor.measuredQuantity || `sensor-${index + 1}`, index)
      : sensor.id?.trim() || crypto.randomUUID(),
    name: sensor.name?.trim() || `Sensor ${index + 1}`,
    sensorType: sensor.sensorType?.trim() || 'Sensor Lainnya',
    manufacturer: sensor.manufacturer?.trim() || '',
    model: sensor.model?.trim() || '',
    serialNumber: sensor.serialNumber?.trim() || '',
    imei: sensor.imei?.trim() || '',
    measuredQuantity: sensor.measuredQuantity?.trim() || '',
    measurementRange: sensor.measurementRange?.trim() || '',
    accuracy: sensor.accuracy?.trim() || '',
    resolution: sensor.resolution?.trim() || '',
    installationPoint: sensor.installationPoint?.trim() || '',
    operatingPrinciple: sensor.operatingPrinciple?.trim() || '',
    performanceCharacteristics: sensor.performanceCharacteristics?.trim() || '',
    sitingExposure: sensor.sitingExposure?.trim() || '',
    shielding: sensor.shielding?.trim() || '',
    heightAboveGroundCm: heightAboveGroundCm(sensor),
    observationProgramme: sensor.observationProgramme?.trim() || '',
    observationTimes: sensor.observationTimes?.trim() || '',
    observer: sensor.observer?.trim() || '',
    averagingMethod: sensor.averagingMethod?.trim() || '',
    dataProcessingMethod: sensor.dataProcessingMethod?.trim() || '',
    dataQualityFlag: sensor.dataQualityFlag?.trim() || 'NOT_EVALUATED',
    measurementUncertainty: sensor.measurementUncertainty?.trim() || '',
    status: sensor.status?.trim() || 'OPERATIONAL',
    description: sensor.description?.trim() || ''
  }))
}

const kosong = (value: unknown) => value === undefined || value === null || value === ''

/**
 * Ketinggian sensor dari permukaan disimpan dalam cm, mengikuti diagram
 * stasiun. Field lama `heightAboveGroundMeters` berlabel meter, tetapi isian di
 * produksi (MAWS Bajoe, 15 Okt 2026: angin 925, TRH 130, barometer 168) sudah
 * diketik dalam cm sesuai diagram, sehingga nilainya dipindah apa adanya,
 * tanpa dikali 100. Field lama tidak ikut disimpan lagi.
 */
function heightAboveGroundCm(sensor: Partial<AssetSensor>) {
  if (!kosong(sensor.heightAboveGroundCm)) return Number(sensor.heightAboveGroundCm)
  if (!kosong(sensor.heightAboveGroundMeters)) return Number(sensor.heightAboveGroundMeters)
  return undefined
}

export function validateSensors(sensors: AssetSensor[], catalogs: CatalogItem[]) {
  if (!sensors.length) throw createError({ statusCode: 400, statusMessage: 'Tambahkan minimal satu sensor pada detail alat' })
  const ids = new Set<string>()
  for (const sensor of sensors) {
    if (ids.has(sensor.id)) throw createError({ statusCode: 400, statusMessage: 'ID sensor tidak boleh duplikat' })
    ids.add(sensor.id)
    if (sensor.name.length < 2 || sensor.name.length > 200) throw createError({ statusCode: 400, statusMessage: 'Nama sensor harus terdiri dari 2-200 karakter' })
    assertCatalogValue(catalogs, 'SENSOR_TYPE', sensor.sensorType, 'Jenis sensor')
    assertCatalogValue(catalogs, 'SENSOR_STATUS', sensor.status, 'Status sensor')
    assertCatalogValue(catalogs, 'MEASURED_QUANTITY', sensor.measuredQuantity, 'Besaran sensor')
    assertCatalogValue(catalogs, 'DATA_QUALITY_FLAG', sensor.dataQualityFlag, 'Flag kualitas data')
    if (sensor.heightAboveGroundCm !== undefined && !Number.isFinite(sensor.heightAboveGroundCm)) {
      throw createError({ statusCode: 400, statusMessage: 'Ketinggian sensor dari permukaan harus berupa angka' })
    }
  }
}

export function sensorQuantities(sensors: AssetSensor[]) {
  return [...new Set(sensors.map(sensor => sensor.measuredQuantity).filter(Boolean))]
}
