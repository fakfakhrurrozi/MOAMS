import { readBody } from 'h3'
import { requireSuperadmin } from '../../utils/auth'
import { maintenanceTemplateUsageCount, presentMaintenanceTemplate, validateMaintenanceTemplatePayload } from '../../utils/maintenance-template-records'
import { readData, writeData } from '../../utils/store'

export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  const id = event.context.params?.id || ''
  const body = await readBody(event)
  const data = await readData()
  const index = data.maintenanceTemplates.findIndex((item) => item.id === id)
  if (index === -1) throw createError({ statusCode: 404, statusMessage: 'Template maintenance tidak ditemukan' })

  const current = data.maintenanceTemplates[index]!
  const usageCount = maintenanceTemplateUsageCount(data, current.id)

  if (Object.keys(body || {}).length === 1 && typeof body.active === 'boolean') {
    const diperbarui = { ...current, active: body.active }
    data.maintenanceTemplates[index] = diperbarui
    await writeData(data)
    return presentMaintenanceTemplate(diperbarui, data)
  }

  const validated = validateMaintenanceTemplatePayload(data, body, current.id)
  if (usageCount > 0 && current.scope !== validated.scope) {
    throw createError({ statusCode: 400, statusMessage: 'Scope template yang sudah digunakan tidak dapat diubah' })
  }

  const diperbarui = {
    ...current,
    ...validated,
    sortOrder: validated.sortOrder || current.sortOrder
  }
  data.maintenanceTemplates[index] = diperbarui
  await writeData(data)
  return presentMaintenanceTemplate(diperbarui, data)
})
