import { applySensorTemplate, sensorTemplateKey, TEMPLATE_SENSOR_FIELDS, type SensorTemplate } from '~~/shared/sensor-template'
import { assertCatalogValue, catalogLabel } from './catalogs'
import type { MoamsData } from './types'

/**
 * Katalog Sensor (Master Data). Isian katalog disalin ke sensor aset saat
 * dipilih di Detail Alat atau saat "Terapkan ke aset"; sensor aset tidak
 * merujuk katalog, sehingga perubahan katalog tidak mengubah aset diam-diam.
 */

const MAKS_TEKS = 10000

export function validateSensorTemplatePayload(data: MoamsData, body: any) {
  const template: Partial<SensorTemplate> = {}
  for (const field of TEMPLATE_SENSOR_FIELDS) {
    const value = String(body?.[field] ?? '').trim()
    if (value.length > MAKS_TEKS) throw createError({ statusCode: 400, statusMessage: `Isian ${field} maksimal ${MAKS_TEKS.toLocaleString('id-ID')} karakter` })
    template[field] = value
  }
  if (!template.name || template.name.length < 2 || template.name.length > 200) {
    throw createError({ statusCode: 400, statusMessage: 'Nama/label sensor harus terdiri dari 2-200 karakter' })
  }
  if (!template.sensorType) throw createError({ statusCode: 400, statusMessage: 'Jenis sensor wajib dipilih' })
  assertCatalogValue(data.catalogs, 'SENSOR_TYPE', template.sensorType, 'Jenis sensor')
  assertCatalogValue(data.catalogs, 'MEASURED_QUANTITY', template.measuredQuantity, 'Besaran sensor')
  return { ...template, active: body?.active !== false } as Omit<SensorTemplate, 'id' | 'createdAt'>
}

/** Sensor aset yang "jenisnya sama" dengan katalog: pabrikan, model, dan besaran sama. */
export function matchingSensors(data: MoamsData, template: SensorTemplate) {
  const key = sensorTemplateKey(template)
  const hasil: Array<{ assetId: string; assetName: string; sensorIndex: number }> = []
  for (const asset of data.assets) {
    ;(asset.sensors || []).forEach((sensor, index) => {
      if (sensorTemplateKey(sensor) === key) hasil.push({ assetId: asset.id, assetName: asset.name, sensorIndex: index })
    })
  }
  return hasil
}

export function presentSensorTemplate(template: SensorTemplate, data: MoamsData) {
  const cocok = matchingSensors(data, template)
  return {
    ...template,
    sensorTypeLabel: catalogLabel(data.catalogs, 'SENSOR_TYPE', template.sensorType),
    measuredQuantityLabel: template.measuredQuantity ? catalogLabel(data.catalogs, 'MEASURED_QUANTITY', template.measuredQuantity) : 'Tidak ada (perangkat pendukung)',
    manufacturerLabel: template.manufacturer ? catalogLabel(data.catalogs, 'MANUFACTURER', template.manufacturer) : '',
    matchingSensorCount: cocok.length,
    matchingAssetCount: new Set(cocok.map(item => item.assetId)).size
  }
}

/**
 * Menyalin isian katalog ke semua sensor aset yang jenisnya sama.
 * mode 'empty' hanya mengisi kolom kosong; 'overwrite' menimpa kolom katalog.
 * Pabrikan, model, dan besaran sensor aset tidak pernah diubah; nama ikut katalog pada mode timpa.
 */
export function applyTemplateToAssets(data: MoamsData, template: SensorTemplate, mode: 'empty' | 'overwrite') {
  let sensorsChanged = 0
  const assetsChanged = new Set<string>()
  const now = new Date().toISOString()
  for (const target of matchingSensors(data, template)) {
    const asset = data.assets.find(item => item.id === target.assetId)!
    const sensor = asset.sensors?.[target.sensorIndex]
    const before = JSON.stringify(sensor)
    applySensorTemplate(sensor as any, template, { hanyaKosong: mode === 'empty' })
    // Mode timpa menyamakan nama/label sensor dengan katalog supaya seragam antaraset;
    // pabrikan, model, dan besaran (kunci pencocokan) tidak diubah.
    if (mode === 'overwrite' && String(template.name || '').trim()) (sensor as any).name = template.name
    if (JSON.stringify(sensor) !== before) {
      sensorsChanged += 1
      assetsChanged.add(asset.id)
      asset.updatedAt = now
    }
  }
  return { matched: matchingSensors(data, template).length, sensorsChanged, assetsChanged: assetsChanged.size }
}

/** Aset acuan bawaan Katalog Sensor: MAWS Bajoe, yang spesifikasinya sudah diisi lengkap. */
export function defaultReferenceAsset(data: MoamsData) {
  return data.assets.find(asset => asset.category === 'MAWS' && /bajoe/i.test(asset.name))
    || data.assets.find(asset => asset.code === 'MAWS-001')
}

/**
 * Menyusun/memperbarui Katalog Sensor dari sensor satu aset acuan (mis. MAWS Bajoe),
 * satu katalog per sensor. Sensor yang jenisnya sudah ada di katalog:
 * mode 'empty' hanya mengisi kolom katalog yang kosong, 'overwrite' menyamakan
 * katalog persis dengan sensor aset acuan (termasuk namanya).
 */
export function catalogFromAsset(data: MoamsData, asset: MoamsData['assets'][number], mode: 'empty' | 'overwrite') {
  const now = new Date().toISOString()
  const rincian: Array<{ id: string; name: string; action: 'created' | 'updated' | 'unchanged'; fields: number }> = []
  const dilihat = new Set<string>()
  data.sensorTemplates = data.sensorTemplates || []
  for (const sensor of asset.sensors || []) {
    if (!String(sensor.name || '').trim()) continue
    const key = sensorTemplateKey(sensor)
    if (dilihat.has(key)) continue
    dilihat.add(key)
    const nilai = (field: string) => String((sensor as any)[field] ?? '').trim()
    const terisi = TEMPLATE_SENSOR_FIELDS.filter(field => nilai(field)).length
    const ada = data.sensorTemplates.find(item => sensorTemplateKey(item) === key)
    if (!ada) {
      const template = { id: crypto.randomUUID(), active: true, createdAt: now } as SensorTemplate
      for (const field of TEMPLATE_SENSOR_FIELDS) (template as any)[field] = nilai(field)
      data.sensorTemplates.push(template)
      rincian.push({ id: template.id, name: template.name, action: 'created', fields: terisi })
      continue
    }
    const sebelum = JSON.stringify(ada)
    for (const field of TEMPLATE_SENSOR_FIELDS) {
      const isi = nilai(field)
      if (!isi) continue
      if (mode === 'overwrite' || !String((ada as any)[field] ?? '').trim()) (ada as any)[field] = isi
    }
    const berubah = JSON.stringify(ada) !== sebelum
    if (berubah) ada.updatedAt = now
    rincian.push({ id: ada.id, name: ada.name, action: berubah ? 'updated' : 'unchanged', fields: terisi })
  }
  return {
    created: rincian.filter(item => item.action === 'created').length,
    updated: rincian.filter(item => item.action === 'updated').length,
    unchanged: rincian.filter(item => item.action === 'unchanged').length,
    rincian
  }
}
