import { requireUser } from '../../utils/auth'
import { kemajuanRadar } from '../../utils/radar-monitoring'

/** Kemajuan pemeriksaan radar yang sedang berjalan, untuk bilah persentase di halaman Monitoring Radar. */
export default defineEventHandler(async (event): Promise<any> => {
  await requireUser(event)
  const tanggal = String(getQuery(event).date || '').trim()
  return await kemajuanRadar(tanggal)
})
