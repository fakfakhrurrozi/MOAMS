import { normalisasiSumber } from '../../../shared/insiden'
import { requireUser } from '../../utils/auth'
import { insidenStore } from '../../utils/insiden-store'
import { runEfektif } from '../../utils/insiden-tampil'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const query = getQuery(event)
  const isi = await insidenStore.read()
  const tampilArsip = query.arsip === '1'
  return {
    kasus: isi.kasus
      .filter(kasus => tampilArsip || !kasus.arsip)
      .map((kasus) => {
        const runs = isi.run.filter(run => run.kasusId === kasus.id).map(runEfektif)
        const laporan = isi.laporan.filter(item => item.kasusId === kasus.id)
        const runTerakhir = runs.sort((a, b) => b.nomorRun - a.nomorRun)[0] || null
        const laporanTerakhir = laporan.sort((a, b) => b.versi - a.versi)[0] || null
        return {
          ...kasus,
          sumber: normalisasiSumber(kasus.sumber),
          runTerakhir: runTerakhir && { id: runTerakhir.id, nomorRun: runTerakhir.nomorRun, status: runTerakhir.status, selesai: runTerakhir.selesai },
          laporanTerakhir: laporanTerakhir && { id: laporanTerakhir.id, versi: laporanTerakhir.versi, status: laporanTerakhir.status }
        }
      })
      .sort((a, b) => b.waktuUtc.localeCompare(a.waktuUtc))
  }
})
