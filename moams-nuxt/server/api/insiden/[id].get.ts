import { normalisasiSumber } from '../../../shared/insiden'
import { requireUser } from '../../utils/auth'
import { insidenStore } from '../../utils/insiden-store'
import { runEfektif } from '../../utils/insiden-tampil'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const id = getRouterParam(event, 'id') || ''
  const isi = await insidenStore.read()
  const kasus = isi.kasus.find(item => item.id === id)
  if (!kasus) throw createError({ statusCode: 404, statusMessage: 'Kasus tidak ditemukan' })
  return {
    // Sumber AWS Maritim pada kasus lama ditampilkan sebagai MAWS (sudah digabung).
    kasus: { ...kasus, sumber: normalisasiSumber(kasus.sumber) },
    run: isi.run.filter(run => run.kasusId === kasus.id).map(runEfektif).sort((a, b) => b.nomorRun - a.nomorRun),
    laporan: isi.laporan.filter(item => item.kasusId === kasus.id).sort((a, b) => b.versi - a.versi),
    audit: isi.audit.filter(item => item.target === kasus.id).slice(-50).reverse()
  }
})
