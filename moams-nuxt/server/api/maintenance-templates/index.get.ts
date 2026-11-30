import { getQuery } from 'h3'
import { requireUser } from '../../utils/auth'
import { presentMaintenanceTemplate, sortTemplates } from '../../utils/maintenance-template-records'
import { readData } from '../../utils/store'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const query = getQuery(event)
  const includeInactive = user.role === 'SUPERADMIN' && query.includeInactive === '1'
  const data = await readData()
  return sortTemplates(data.maintenanceTemplates)
    .filter((item) => includeInactive || item.active)
    .map((item) => presentMaintenanceTemplate(item, data))
})
