import { sensorTemplateKey, TEMPLATE_SENSOR_FIELDS, type SensorTemplate } from '~~/shared/sensor-template'
import { catalogFromAsset, defaultReferenceAsset } from '../sensor-templates'
import type { MoamsData } from '../types'

/**
 * Menyusun Katalog Sensor awal.
 * 1. MAWS Bajoe adalah aset acuan: ke-18 sensornya (termasuk panel surya,
 *    baterai, SIM card, tide staff) menjadi katalog dengan nama dan isian
 *    persis seperti di MAWS Bajoe saat rilis dipasang.
 * 2. Jenis sensor lain yang belum ada (pabrikan + model + besaran berbeda)
 *    dibuatkan katalog dari sensor yang paling lengkap di kelompoknya, nama dari
 *    nama yang paling sering dipakai. Sensor tanpa pabrikan dan model di luar
 *    aset acuan tidak dibuatkan katalog.
 */
export const KATALOG_SENSOR_MIGRATION = 'katalog-sensor-2026-10'

const SPESIFIKASI = TEMPLATE_SENSOR_FIELDS.filter(field => !['name', 'sensorType', 'measuredQuantity', 'manufacturer', 'model'].includes(field))

export function applyKatalogSensor(data: MoamsData) {
  const acuan = defaultReferenceAsset(data)
  const dariAcuan = acuan ? catalogFromAsset(data, acuan, 'empty') : null
  const kelompok = new Map<string, any[]>()
  for (const asset of data.assets) {
    for (const sensor of asset.sensors || []) {
      if (!String(sensor.manufacturer || '').trim() && !String(sensor.model || '').trim()) continue
      const key = sensorTemplateKey(sensor)
      if (!kelompok.has(key)) kelompok.set(key, [])
      kelompok.get(key)!.push(sensor)
    }
  }
  const sudahAda = new Set((data.sensorTemplates || []).map(sensorTemplateKey))
  const dibuat: string[] = []
  const now = new Date().toISOString()
  for (const [key, sensors] of kelompok) {
    if (sudahAda.has(key)) continue
    const terisi = (sensor: any) => SPESIFIKASI.filter(field => String(sensor[field] ?? '').trim()).length
    const contoh = [...sensors].sort((a, b) => terisi(b) - terisi(a))[0]
    const hitungNama = new Map<string, number>()
    for (const sensor of sensors) hitungNama.set(sensor.name, (hitungNama.get(sensor.name) || 0) + 1)
    const nama = [...hitungNama].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
    const template = { id: crypto.randomUUID(), active: true, createdAt: now } as SensorTemplate
    for (const field of TEMPLATE_SENSOR_FIELDS) (template as any)[field] = String(contoh[field] ?? '').trim()
    template.name = nama
    data.sensorTemplates = [...(data.sensorTemplates || []), template]
    dibuat.push(`${template.manufacturer || '-'} ${template.model || '-'} (${template.measuredQuantity || 'pendukung'}): ${sensors.length} sensor, ${terisi(contoh)} kolom spesifikasi terisi`)
  }
  return {
    acuan: acuan ? `${acuan.code} ${acuan.name}: ${dariAcuan!.created} katalog` : 'aset acuan tidak ditemukan',
    dibuat: dibuat.length + (dariAcuan?.created || 0),
    rincian: dibuat
  }
}
