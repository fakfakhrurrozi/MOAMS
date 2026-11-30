import { requireSuperadmin } from '../../utils/auth'
import { catalogUsage } from '../../utils/catalog-usage'
import { readData, writeData } from '../../utils/store'

export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  const id = getRouterParam(event, 'id') || ''
  const data = await readData()
  const item = data.catalogs.find(candidate => candidate.id === id && !candidate.deleted)
  if (!item) throw createError({ statusCode: 404, statusMessage: 'Master data tidak ditemukan' })

  const usage = catalogUsage(data, item)
  if (usage.count) {
    throw createError({
      statusCode: 409,
      statusMessage: `${item.label} belum dapat dihapus karena digunakan oleh ${usage.sources.join(', ')}. Ubah referensinya atau nonaktifkan data ini.`
    })
  }

  item.active = false
  item.deleted = true
  await writeData(data)
  return { success: true }
})
