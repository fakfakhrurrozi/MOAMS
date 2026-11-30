import { requireUser } from '../../../utils/auth'
import { presentUsage } from '../../../utils/portable'
import { readData } from '../../../utils/store'

/** Log penggunaan portable; filter: assetId, active=1 (yang sedang berjalan). */
export default defineEventHandler(async (event) => {
  await requireUser(event)
  const q = getQuery(event)
  const data = await readData()
  const usages = (data.portableUsage || []).filter(usage =>
    (!q.assetId || usage.assetId === q.assetId) && (q.active !== '1' || !usage.endDate))
  return presentUsage(data, usages)
})
