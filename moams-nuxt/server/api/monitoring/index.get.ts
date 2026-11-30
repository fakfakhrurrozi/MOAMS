import { requireUser } from '../../utils/auth'
import { monitoringSnapshotForPage } from '../../utils/monitoring'
import { readData } from '../../utils/store'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const monitoring = await monitoringSnapshotForPage(await readData())
  if (!monitoring) throw createError({ statusCode: 503, statusMessage: 'Data monitoring belum tersedia' })
  return monitoring
})
