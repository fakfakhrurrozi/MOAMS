import { requireSuperadmin } from '../../utils/auth'
import { maintenanceTemplateUsageCount } from '../../utils/maintenance-template-records'
import { readData, writeData } from '../../utils/store'

export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  const id = event.context.params?.id || ''
  const data = await readData()
  const index = data.maintenanceTemplates.findIndex((item) => item.id === id)
  if (index === -1) throw createError({ statusCode: 404, statusMessage: 'Template maintenance tidak ditemukan' })

  const item = data.maintenanceTemplates[index]!
  const usageCount = maintenanceTemplateUsageCount(data, item.id)
  if (usageCount > 0) {
    throw createError({ statusCode: 400, statusMessage: 'Template sudah digunakan pada riwayat maintenance dan tidak dapat dihapus' })
  }

  data.maintenanceTemplates.splice(index, 1)
  await writeData(data)
  return { deleted: true, id: item.id }
})
