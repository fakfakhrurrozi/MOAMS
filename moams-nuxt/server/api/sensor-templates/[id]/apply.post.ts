import { readBody } from 'h3'
import { requireSuperadmin } from '../../../utils/auth'
import { applyTemplateToAssets } from '../../../utils/sensor-templates'
import { readData, saveStateBackup, writeData } from '../../../utils/store'

/**
 * Menyalin isian katalog ke semua sensor aset yang pabrikan, model, dan
 * besarannya sama. `preview: true` hanya menghitung tanpa menyimpan. Sebelum
 * menyimpan, data dicadangkan (moams_state_backups / server/data/backups).
 */
export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  const id = getRouterParam(event, 'id') || ''
  const body = await readBody(event)
  const mode = body?.mode === 'overwrite' ? 'overwrite' : 'empty'
  const data = await readData()
  const template = (data.sensorTemplates || []).find(item => item.id === id)
  if (!template) throw createError({ statusCode: 404, statusMessage: 'Katalog sensor tidak ditemukan' })

  const salinan = structuredClone(data)
  const hasil = applyTemplateToAssets(salinan, structuredClone(template), mode)
  if (body?.preview || !hasil.sensorsChanged) return { ...hasil, mode, saved: false }

  const label = String(template.model || template.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  await saveStateBackup(data, `sebelum-terapkan-katalog-${label}`.slice(0, 120))
  await writeData(salinan)
  return { ...hasil, mode, saved: true }
})
