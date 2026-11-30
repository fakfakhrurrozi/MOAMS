import { requireUser } from '../../../../utils/auth'
import { bersihkanIsi, pratinjauPlot } from '../../../../utils/insiden-laporan'

/** Plot laporan (PNG) yang akan masuk DOCX, sesuai pilihan aloptama di editor. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const isi = bersihkanIsi(await readBody(event), user.name || user.username)
  return await pratinjauPlot(getRouterParam(event, 'runId') || '', isi)
})
