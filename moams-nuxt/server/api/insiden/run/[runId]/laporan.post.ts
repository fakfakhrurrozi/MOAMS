import { requireIzin } from '../../../../utils/auth'
import { bersihkanIsi, buatLaporan } from '../../../../utils/insiden-laporan'

export default defineEventHandler(async (event) => {
  const user = await requireIzin(event, 'laporan.ubah')
  const body = await readBody(event).catch(() => ({}))
  const laporan = await buatLaporan(getRouterParam(event, 'runId') || '', user, bersihkanIsi(body, user.name || user.username))
  return { laporan }
})
