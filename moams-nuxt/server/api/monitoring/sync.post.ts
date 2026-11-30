import { requireSuperadmin } from '../../utils/auth'
import { syncMonitoringSnapshot } from '../../utils/monitoring'

export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  try {
    return await syncMonitoringSnapshot()
  } catch {
    throw createError({ statusCode: 503, statusMessage: 'API monitoring sedang tidak dapat diakses. Snapshot terakhir tetap digunakan.' })
  }
})
