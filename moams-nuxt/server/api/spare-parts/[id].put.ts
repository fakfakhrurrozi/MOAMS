import { requireIzin } from '../../utils/auth'
import { validateSparePart } from '../../utils/spare-parts'
import { readData, writeData } from '../../utils/store'
import type { SparePart } from '../../utils/types'

/** Ubah data barang. Kiriman `{ active: false }` saja mengarsipkan, `{ active: true }` memulihkan. */
export default defineEventHandler(async (event) => {
  await requireIzin(event, 'sukucadang.ubah')
  const id = getRouterParam(event, 'id') || ''
  const body = await readBody<Partial<SparePart>>(event)
  const data = await readData()
  const part = (data.spareParts || []).find(item => item.id === id)
  if (!part) throw createError({ statusCode: 404, statusMessage: 'Suku cadang tidak ditemukan' })
  if (typeof body.active === 'boolean' && Object.keys(body).length === 1) {
    part.active = body.active
  } else {
    Object.assign(part, validateSparePart(data, { ...part, ...body }, part.id))
  }
  part.updatedAt = new Date().toISOString()
  await writeData(data)
  return part
})
