import { requireSuperadmin } from '../../utils/auth'
import { syncXband } from '../../utils/xband-sync'

// Sinkronisasi manual, misalnya untuk memeriksa laporan terbaru tanpa menunggu jadwal.
export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  const result = await syncXband({ trigger: 'manual' })
  if (!result.ok) throw createError({ statusCode: 502, statusMessage: `Sinkronisasi X-Band gagal: ${result.error}` })
  return result
})
