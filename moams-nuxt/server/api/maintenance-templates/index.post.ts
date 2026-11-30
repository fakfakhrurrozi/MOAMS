import { readBody } from 'h3'
import { requireSuperadmin } from '../../utils/auth'
import { presentMaintenanceTemplate, validateMaintenanceTemplatePayload } from '../../utils/maintenance-template-records'
import { readData, writeData } from '../../utils/store'

export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  const body = await readBody(event)
  const data = await readData()
  const validated = validateMaintenanceTemplatePayload(data, body)
  const nextSortOrder = Math.max(0, ...data.maintenanceTemplates.map((item) => item.sortOrder || 0)) + 1
  const template = {
    id: crypto.randomUUID(),
    category: validated.category,
    maintenanceType: validated.maintenanceType,
    scope: validated.scope,
    section: validated.section,
    activityLabel: validated.activityLabel,
    measuredQuantity: validated.measuredQuantity,
    sensorType: validated.sensorType,
    active: validated.active,
    sortOrder: validated.sortOrder || nextSortOrder,
    createdAt: new Date().toISOString()
  }
  data.maintenanceTemplates.push(template)
  await writeData(data)
  return presentMaintenanceTemplate(template, data)
})
