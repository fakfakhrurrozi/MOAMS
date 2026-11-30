import { requireIzin } from '../../../utils/auth'
import { presentUsage, validateUsage } from '../../../utils/portable'
import { readData, writeData } from '../../../utils/store'
import type { PortableUsage } from '../../../utils/types'

/** Ubah penggunaan, termasuk mencatat pengembalian (isi endDate dan kondisi kembali). */
export default defineEventHandler(async (event) => {
  await requireIzin(event, 'portable.pakai')
  const id = getRouterParam(event, 'id') || ''
  const body = await readBody<Partial<PortableUsage>>(event)
  const data = await readData()
  const usage = (data.portableUsage || []).find(item => item.id === id)
  if (!usage) throw createError({ statusCode: 404, statusMessage: 'Penggunaan tidak ditemukan' })
  Object.assign(usage, validateUsage(data, { ...usage, ...body, assetId: usage.assetId }, usage.id), { updatedAt: new Date().toISOString() })
  await writeData(data)
  return presentUsage(data, [usage])[0]
})
