import { requireUser } from '../utils/auth'
import { systemAlerts } from '../utils/system-alerts'

/** Alert sistem monitoring untuk pop-up dan suara di peramban (pengguna yang login). */
export default defineEventHandler(async (event) => {
  await requireUser(event)
  return systemAlerts()
})
