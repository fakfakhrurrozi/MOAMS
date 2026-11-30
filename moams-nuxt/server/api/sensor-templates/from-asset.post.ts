import { readBody } from 'h3'
import { requireSuperadmin } from '../../utils/auth'
import { applyTemplateToAssets, catalogFromAsset, defaultReferenceAsset } from '../../utils/sensor-templates'
import { readData, saveStateBackup, writeData } from '../../utils/store'

/**
 * Katalog Sensor dari aset acuan (bawaan MAWS Bajoe): setiap sensor aset acuan
 * menjadi/memperbarui satu katalog. `applyToAssets: true` sekaligus mengisi
 * kolom yang masih KOSONG pada sensor sejenis di aset lain. `preview: true`
 * hanya menghitung. Sebelum menyimpan, data dicadangkan.
 */
export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  const body = await readBody(event)
  const mode = body?.mode === 'overwrite' ? 'overwrite' : 'empty'
  const data = await readData()
  const asset = body?.assetId ? data.assets.find(item => item.id === body.assetId) : defaultReferenceAsset(data)
  if (!asset) throw createError({ statusCode: 404, statusMessage: 'Aset acuan tidak ditemukan' })

  const salinan = structuredClone(data)
  const katalog = catalogFromAsset(salinan, salinan.assets.find(item => item.id === asset.id)!, mode)
  let sensorsChanged = 0
  const assetsChanged = new Set<string>()
  if (body?.applyToAssets) {
    const idKatalog = new Set(katalog.rincian.map(item => item.id))
    for (const template of salinan.sensorTemplates || []) {
      if (!idKatalog.has(template.id)) continue
      const sebelum = new Map(salinan.assets.map(item => [item.id, JSON.stringify(item.sensors)]))
      const hasil = applyTemplateToAssets(salinan, template, 'empty')
      sensorsChanged += hasil.sensorsChanged
      for (const item of salinan.assets) if (sebelum.get(item.id) !== JSON.stringify(item.sensors)) assetsChanged.add(item.id)
    }
  }
  const ringkasan = {
    asset: { id: asset.id, code: asset.code, name: asset.name },
    mode,
    ...katalog,
    sensorsChanged,
    assetsChanged: assetsChanged.size
  }
  const adaPerubahan = katalog.created || katalog.updated || sensorsChanged
  if (body?.preview || !adaPerubahan) return { ...ringkasan, saved: false }

  await saveStateBackup(data, `sebelum-katalog-dari-${String(asset.code || asset.name).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`.slice(0, 120))
  await writeData(salinan)
  return { ...ringkasan, saved: true }
})
