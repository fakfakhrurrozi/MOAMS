import { syncAwsMaritim } from '../../utils/aws-maritim'
import { requireSuperadmin } from '../../utils/auth'

// Sinkronisasi manual, misalnya untuk memeriksa laporan terbaru tanpa menunggu jadwal.
export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  const result = await syncAwsMaritim({ trigger: 'manual' })
  if (!result.ok) throw createError({ statusCode: 502, statusMessage: `Sinkronisasi AWS Maritim gagal: ${result.error}` })
  return result
})
