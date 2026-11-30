import { requireUser } from '../../../utils/auth'
import { bacaHasilRun, insidenStore } from '../../../utils/insiden-store'
import { runEfektif } from '../../../utils/insiden-tampil'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const runId = getRouterParam(event, 'runId') || ''
  const isi = await insidenStore.read()
  const run = isi.run.find(item => item.id === runId)
  if (!run) throw createError({ statusCode: 404, statusMessage: 'Run tidak ditemukan' })
  const efektif = runEfektif(run)
  const hasil = efektif.status === 'RUNNING' ? null : await bacaHasilRun(run.id)
  return { run: efektif, hasil }
})
