import { requireUser } from '../../../../utils/auth'
import { ambilNarasi, bersihkanIsi } from '../../../../utils/insiden-laporan'

/** Narasi otomatis dengan pilihan aloptama dan waktu acuan yang sedang diatur di editor (belum disimpan). */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const isi = bersihkanIsi(await readBody(event), user.name || user.username)
  return await ambilNarasi(getRouterParam(event, 'runId') || '', user.name || user.username, { pilihan: isi.pilihan || {}, waktuAcuanMenit: isi.waktuAcuanMenit })
})
