import { requireIzin } from '../../../utils/auth'
import { mulaiRun } from '../../../utils/insiden-analisis'
import { insidenStore } from '../../../utils/insiden-store'

export default defineEventHandler(async (event) => {
  const user = await requireIzin(event, 'laporan.ubah')
  const id = getRouterParam(event, 'id') || ''
  const isi = await insidenStore.read()
  const kasus = isi.kasus.find(item => item.id === id)
  if (!kasus) throw createError({ statusCode: 404, statusMessage: 'Kasus tidak ditemukan' })
  if (isi.run.some(run => run.kasusId === kasus.id && run.status === 'RUNNING' && Date.now() - Date.parse(run.dimulai) < 10 * 60_000)) {
    throw createError({ statusCode: 409, statusMessage: 'Analisis kasus ini masih berjalan.' })
  }
  const run = await mulaiRun(structuredClone(kasus), user.username)
  return { run }
})
