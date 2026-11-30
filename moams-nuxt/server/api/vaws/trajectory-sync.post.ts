import { requireSuperadmin } from '../../utils/auth'
import { syncVawsTrajectory } from '../../utils/vaws-sync'

// Sinkronisasi manual, misalnya untuk mengisi ulang data setelah gangguan.
// `full=1` mengambil ulang seluruh masa simpan, bukan hanya data terbaru.
export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  const query = getQuery(event)
  const result = await syncVawsTrajectory({ full: query.full === '1' || query.full === 'true', trigger: 'manual' })
  if (!result.ok) throw createError({ statusCode: 502, statusMessage: `Sinkronisasi trajectory gagal: ${result.error}` })
  return result
})
