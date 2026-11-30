import { requireUser } from '../../utils/auth'
import { esCredentialsConfigured } from '../../utils/es-performance'
import { cekLayanan } from '../../utils/insiden-laporan'

export default defineEventHandler(async (event): Promise<any> => {
  await requireUser(event)
  return { layanan: await cekLayanan(), elasticsearch: esCredentialsConfigured() }
})
