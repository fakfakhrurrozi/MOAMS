/**
 * Katalog Sensor (Master Data): isian Detail Alat yang seragam untuk satu jenis
 * sensor. Saat dipilih di Detail Alat, isian ini DISALIN ke sensor aset (tidak
 * dirujuk/di-join), sehingga sensor aset tetap utuh walau katalog diubah.
 *
 * Field kondisi lapangan dan identitas unit tidak ada di katalog dan selalu
 * diisi manual per aset (MANUAL_SENSOR_FIELDS).
 */

/** Field yang diisi dari katalog. */
export const TEMPLATE_SENSOR_FIELDS = [
  'name',
  'sensorType',
  'measuredQuantity',
  'manufacturer',
  'model',
  'measurementRange',
  'accuracy',
  'resolution',
  'shielding',
  'measurementUncertainty',
  'operatingPrinciple',
  'performanceCharacteristics',
  'sitingExposure',
  'observationProgramme',
  'observationTimes',
  'averagingMethod',
  'dataProcessingMethod'
] as const

export type TemplateSensorField = typeof TEMPLATE_SENSOR_FIELDS[number]

/** Field yang tetap diisi manual per unit/lokasi. */
export const MANUAL_SENSOR_FIELDS = [
  'serialNumber', 'imei', 'status', 'installationPoint', 'heightAboveGroundCm', 'dataQualityFlag', 'observer', 'description'
] as const

export interface SensorTemplate extends Record<TemplateSensorField, string> {
  id: string
  active: boolean
  createdAt: string
  updatedAt?: string
}

/**
 * Field identitas pencocok: sensor aset dianggap "jenis yang sama" bila pabrikan,
 * model, dan besarannya sama. Perangkat tanpa pabrikan dan model (panel surya,
 * baterai, rain gauge MAWS, dll.) dicocokkan lewat namanya.
 */
export function sensorTemplateKey(item: { name?: string; manufacturer?: string; model?: string; measuredQuantity?: string }) {
  const bersih = (value?: string) => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ')
  if (!bersih(item.manufacturer) && !bersih(item.model)) return `nama:${bersih(item.name)}|${bersih(item.measuredQuantity)}`
  return `${bersih(item.manufacturer)}|${bersih(item.model)}|${bersih(item.measuredQuantity)}`
}

/** Identitas sensor: tidak ditimpa saat katalog diterapkan ke sensor yang sudah ada. */
export const IDENTITY_SENSOR_FIELDS: readonly TemplateSensorField[] = ['name', 'manufacturer', 'model', 'measuredQuantity']

/**
 * Salin isian katalog ke sensor.
 * - `hanyaKosong`: hanya mengisi kolom yang masih kosong.
 * - `termasukIdentitas`: ikut menyalin nama/pabrikan/model/besaran (untuk sensor baru).
 */
export function applySensorTemplate<T extends Record<string, any>>(
  sensor: T,
  template: Partial<SensorTemplate>,
  options: { hanyaKosong?: boolean; termasukIdentitas?: boolean } = {}
): T {
  const { hanyaKosong = false, termasukIdentitas = false } = options
  for (const field of TEMPLATE_SENSOR_FIELDS) {
    if (!termasukIdentitas && IDENTITY_SENSOR_FIELDS.includes(field)) continue
    const value = template[field]
    if (value === undefined || value === null || value === '') continue
    if (hanyaKosong && sensor[field] !== undefined && sensor[field] !== null && String(sensor[field]).trim() !== '') continue
    ;(sensor as any)[field] = value
  }
  return sensor
}
