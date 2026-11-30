import { requireIzin } from '../../../../utils/auth'
import { bersihkanIsi, simpanDraftNarasi } from '../../../../utils/insiden-laporan'

export default defineEventHandler(async (event) => {
  const user = await requireIzin(event, 'laporan.ubah')
  const isi = bersihkanIsi(await readBody(event), user.name || user.username)
  await simpanDraftNarasi(getRouterParam(event, 'runId') || '', isi, user.username)
  return { ok: true }
})
